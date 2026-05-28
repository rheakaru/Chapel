import React, { useState, useEffect, useRef, useCallback } from 'react';
import { TOUR_STEPS } from '../demoTourConfig.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── Ghost cursor SVG ──────────────────────────────────────────────────────

function GhostCursor({ x, y }) {
  return (
    <div className="demo-cursor" style={{ left: x, top: y }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M5 3l14 8-6 2-2 6z" fill="var(--gold)" stroke="var(--bg)" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

// ─── Spotlight overlay ─────────────────────────────────────────────────────

function Spotlight({ rect }) {
  if (!rect) return <div className="demo-spotlight" style={{ opacity: 0 }} />;
  const pad = 12;
  return (
    <div
      className="demo-spotlight"
      style={{
        left: rect.left - pad,
        top: rect.top - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
        opacity: 1,
      }}
    />
  );
}

// ─── Tooltip callout ───────────────────────────────────────────────────────

function Tooltip({ rect, text, containerW, containerH }) {
  if (!rect || !text) return null;

  const style = {};
  const tooltipH = 120; // estimated max tooltip height
  const tooltipW = 380;

  // Vertical: prefer below target, flip above if no room, clamp to viewport
  if (rect.bottom + tooltipH + 20 < containerH) {
    style.top = Math.max(8, rect.bottom + 16);
  } else if (rect.top - tooltipH - 20 > 0) {
    style.top = Math.max(8, rect.top - tooltipH - 16);
  } else {
    // Neither fits well — place in the middle of the screen
    style.top = Math.max(8, containerH / 2 - tooltipH / 2);
  }

  // Horizontal: prefer right-aligned to target, clamp to viewport
  const idealLeft = Math.max(16, rect.left);
  if (idealLeft + tooltipW < containerW - 16) {
    style.left = idealLeft;
  } else {
    style.left = Math.max(16, containerW - tooltipW - 16);
  }

  return (
    <div className="demo-tooltip" style={style}>
      <div className="demo-tooltip-text">{text}</div>
    </div>
  );
}

// ─── Progress bar ──────────────────────────────────────────────────────────

function ProgressBar({ current, total, onSkip }) {
  const pct = ((current + 1) / total) * 100;
  return (
    <div className="demo-progress">
      <div className="demo-progress-bar" style={{ width: `${pct}%` }} />
      <div className="demo-progress-info">
        <span className="demo-progress-counter">{current + 1} / {total}</span>
        <button className="demo-progress-skip" onClick={onSkip}>Skip demo</button>
      </div>
    </div>
  );
}

// ─── Ripple effect on click ────────────────────────────────────────────────

function showRipple(el) {
  const rect = el.getBoundingClientRect();
  const ripple = document.createElement('div');
  ripple.className = 'demo-ripple';
  ripple.style.left = `${rect.left + rect.width / 2}px`;
  ripple.style.top = `${rect.top + rect.height / 2}px`;
  document.body.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
}

// ─── Type text into an input with realistic timing ─────────────────────────

async function typeIntoElement(el, text, abortRef) {
  el.focus();

  // Determine the right native setter based on element type
  const isInput = el.tagName === 'INPUT';
  const isTextarea = el.tagName === 'TEXTAREA';
  const isContentEditable = el.getAttribute('contenteditable') === 'true' || el.closest('[contenteditable]');

  const nativeSetter = isInput
    ? Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    : isTextarea
      ? Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
      : null;

  for (let i = 0; i < text.length; i++) {
    if (abortRef.current) return;

    if (isContentEditable) {
      // For TipTap/contenteditable: insert text via execCommand
      document.execCommand('insertText', false, text[i]);
    } else if (nativeSetter) {
      // For React controlled inputs: use native setter + dispatch
      nativeSetter.call(el, el.value + text[i]);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      el.value = (el.value || '') + text[i];
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    const isSpace = text[i] === ' ' || text[i] === ',' || text[i] === '.';
    const delay = isSpace ? 80 + Math.random() * 120 : 40 + Math.random() * 80;
    await sleep(delay);
  }
}

// ─── Main DemoTour component ───────────────────────────────────────────────

export default function DemoTour({ onEnd }) {
  const [step, setStep] = useState(() => {
    const saved = sessionStorage.getItem('chapel-demo-step');
    const n = saved ? parseInt(saved, 10) : 0;
    // Guard: if the saved step is invalid or past the end of the current tour, start over
    if (isNaN(n) || n < 0 || n >= TOUR_STEPS.length) return 0;
    return n;
  });
  // Persist step to sessionStorage for cross-navigation survival
  useEffect(() => { sessionStorage.setItem('chapel-demo-step', String(step)); }, [step]);
  const [cursorPos, setCursorPos] = useState({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const [targetRect, setTargetRect] = useState(null);
  const [showTooltip, setShowTooltip] = useState(false);
  const [dims, setDims] = useState({ w: window.innerWidth, h: window.innerHeight });
  const abortRef = useRef(false);
  const timerRef = useRef(null);

  const currentStep = TOUR_STEPS[step];

  // Track window size
  useEffect(() => {
    const onResize = () => setDims({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ─── Execute each step ───────────────────────────────────────────────

  useEffect(() => {
    if (!currentStep) { endTour(); return; }
    abortRef.current = false;

    const actionDelay = currentStep.delay ?? 600;

    async function runStep() {
      // Find target element
      let el = null;
      if (currentStep.target) {
        // Wait a bit for DOM to settle after navigation
        await sleep(actionDelay);
        el = document.querySelector(currentStep.target);
        // Retry once if not found (page might still be rendering)
        if (!el) {
          await sleep(500);
          el = document.querySelector(currentStep.target);
        }
      }

      if (el) {
        const rect = el.getBoundingClientRect();
        // Move cursor to target center
        setCursorPos({ x: rect.left + rect.width / 2 - 5, y: rect.top + rect.height / 2 - 3 });
        // Wait for cursor transition
        await sleep(650);
        // Update target rect for spotlight
        setTargetRect(rect);
        setShowTooltip(true);

        // Execute action
        switch (currentStep.action) {
          case 'click':
          case 'navigate':
            showRipple(el);
            el.classList.add('demo-pulse');
            await sleep(350);
            el.click();
            el.classList.remove('demo-pulse');
            break;

          case 'type':
            if (currentStep.typeText) {
              await typeIntoElement(el, currentStep.typeText, abortRef);
            }
            break;

          case 'exec':
            if (currentStep.exec) {
              await sleep(200);
              await currentStep.exec();
            }
            break;

          case 'highlight':
            break;

          case 'wait':
          default:
            break;
        }
      } else if (currentStep.action === 'wait') {
        setTargetRect(null);
        setShowTooltip(false);
      } else if (currentStep.action === 'exec' && currentStep.exec) {
        // Exec without a target element
        await sleep(actionDelay);
        await currentStep.exec();
        if (currentStep.tooltip) setShowTooltip(true);
      }

      // Auto-advance after duration
      if (!abortRef.current) {
        timerRef.current = setTimeout(() => {
          setShowTooltip(false);
          setTargetRect(null);
          setStep(s => s + 1);
        }, currentStep.duration);
      }
    }

    runStep();

    return () => {
      abortRef.current = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [step]);

  function endTour() {
    abortRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    sessionStorage.removeItem('chapel-demo-step');
    // Remove ?demo=1 from URL
    const url = new URL(window.location.href);
    url.searchParams.delete('demo');
    window.history.replaceState({}, '', url.toString());
    if (onEnd) onEnd();
  }

  if (!currentStep) return null;

  return (
    <>
      <Spotlight rect={targetRect} />
      <GhostCursor x={cursorPos.x} y={cursorPos.y} />
      {showTooltip && currentStep.tooltip && (
        <Tooltip
          rect={targetRect}
          text={currentStep.tooltip}
          containerW={dims.w}
          containerH={dims.h}
        />
      )}
      <ProgressBar current={step} total={TOUR_STEPS.length} onSkip={endTour} />
    </>
  );
}
