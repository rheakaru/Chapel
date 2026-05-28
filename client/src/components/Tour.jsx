import React, { useState, useEffect } from 'react';

const TOUR_KEY = 'chapel-tour-completed';

const TOUR_STEPS = [
  {
    target: '.nav-brand',
    title: 'Welcome to Chapel',
    body: 'A sanctuary for art, books, poems, quotes, articles, and ideas that moved you. Everything you add here becomes part of your personal constellation.',
    position: 'bottom',
  },
  {
    target: '.nav-links a[href="/library"]',
    title: 'Your Chapel',
    body: 'This is your library — all the works you\'ve added. You can add books, artworks, poems, quotes, songs, movies, TV shows, and articles. Each one becomes a "node" in your chapel.',
    position: 'bottom',
  },
  {
    target: '.nav-links a[href="/map"]',
    title: 'Constellation',
    body: 'See all your works as a living star map. Works that share tags, ideas, or themes are connected by lines. Drag nodes apart to explore clusters. Click keywords to filter.',
    position: 'bottom',
  },
  {
    target: '.nav-links a[href="/visualize"]',
    title: 'Visualize',
    body: 'Enter any theme, question, or quote. Claude reads your entire library and creates a visualization of the works that connect to it.',
    position: 'bottom',
  },
  {
    target: '.nav-links a[href="/connect"]',
    title: 'Connect',
    body: 'Put specific works in conversation. Pick a book, a painting, and a poem — write what each contributes to a shared question — then generate a visual essay of how they speak to each other.',
    position: 'bottom',
  },
  {
    target: '.nav-links a[href="/essay"]',
    title: 'Living Essay',
    body: 'Write essays with @mentions of your works and ~references to ideas. Publish them as beautiful, shareable read-only pages where readers can click to explore the works you reference.',
    position: 'bottom',
  },
];

export function useTourNeeded() {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    setNeeded(!localStorage.getItem(TOUR_KEY));
  }, []);
  return needed;
}

export function completeTour() {
  localStorage.setItem(TOUR_KEY, 'true');
}

export function resetTour() {
  localStorage.removeItem(TOUR_KEY);
}

export default function Tour({ onComplete }) {
  const [step, setStep] = useState(0);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const current = TOUR_STEPS[step];

  useEffect(() => {
    if (!current) return;
    const el = document.querySelector(current.target);
    if (el) {
      const rect = el.getBoundingClientRect();
      const scrollY = window.scrollY;
      setPos({
        top: current.position === 'bottom' ? rect.bottom + scrollY + 12 : rect.top + scrollY - 12,
        left: Math.max(16, Math.min(rect.left + rect.width / 2 - 160, window.innerWidth - 340)),
      });
      // Highlight the element
      el.style.position = 'relative';
      el.style.zIndex = '1001';
      return () => {
        el.style.position = '';
        el.style.zIndex = '';
      };
    }
  }, [step, current]);

  function handleNext() {
    if (step >= TOUR_STEPS.length - 1) {
      completeTour();
      if (onComplete) onComplete();
    } else {
      setStep(step + 1);
    }
  }

  function handleSkip() {
    completeTour();
    if (onComplete) onComplete();
  }

  if (!current) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="tour-backdrop" onClick={handleSkip} />

      {/* Tooltip */}
      <div className="tour-tooltip" style={{ top: pos.top, left: pos.left }}>
        <div className="tour-step-indicator">
          {step + 1} of {TOUR_STEPS.length}
        </div>
        <div className="tour-title">{current.title}</div>
        <div className="tour-body">{current.body}</div>
        <div className="tour-actions">
          <button className="tour-skip" onClick={handleSkip}>Skip tour</button>
          <button className="tour-next" onClick={handleNext}>
            {step >= TOUR_STEPS.length - 1 ? 'Get started' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );
}
