import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { getPublicEssay } from '../api.js';
import { prepareWithSegments, layoutNextLineRange, materializeLineRange } from '@chenglou/pretext';

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

function parseContent(html) {
  if (!html) return [];
  const segs = [];
  const norm = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n').replace(/<p[^>]*>/gi, '').replace(/<\/p>/gi, '\n');
  const re = /<span class="essay-(node|tag)-mention"[^>]*data-id="([^"]*)"[^>]*data-label="([^"]*)"[^>]*>([^<]*)<\/span>/g;
  let last = 0, m;
  while ((m = re.exec(norm)) !== null) {
    const before = norm.slice(last, m.index).replace(/<[^>]+>/g, '');
    if (before) segs.push({ type: 'text', text: before });
    segs.push({ type: m[1] === 'node' ? 'node' : 'tag', id: m[2], label: m[3], display: m[4] });
    last = m.index + m[0].length;
  }
  const rest = norm.slice(last).replace(/<[^>]+>/g, '');
  if (rest) segs.push({ type: 'text', text: rest });
  return segs;
}

// ─── Widget cards (DOM, positioned in reflowed space) ──────────────────────

function NodeWidget({ node, onClose, lm }) {
  if (!node) return null;
  const bg = lm ? '#f5f2ed' : '#1a1a1a'; const bd = lm ? '#ddd5c8' : '#333'; const tc = lm ? '#222' : '#e2ddd5'; const dim = lm ? '#888' : '#7a7670';
  return (
    <div style={{ background: bg, border: `1px solid ${bd}`, borderRadius: 8, padding: '0.85rem', color: tc, boxShadow: '0 4px 16px rgba(0,0,0,0.15)', position: 'relative' }}>
      <button onClick={onClose} style={{ position: 'absolute', top: 4, right: 8, background: 'none', border: 'none', color: dim, cursor: 'pointer', fontSize: '1rem' }}>×</button>
      {node.coverUrl && <img src={node.coverUrl} alt="" style={{ width: '100%', maxHeight: 140, objectFit: 'cover', borderRadius: 4, marginBottom: '0.5rem' }} />}
      <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.5rem', color: dim, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{TYPE_ICONS[node.type]} {node.type}</div>
      <div style={{ fontSize: '0.95rem', lineHeight: 1.3 }}>{node.title}</div>
      {node.author && <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.65rem', color: dim }}>{node.author}</div>}
      {node.summary && <div style={{ fontSize: '0.78rem', fontStyle: 'italic', color: dim, marginTop: '0.3rem', lineHeight: 1.4 }}>{node.summary.slice(0, 160)}</div>}
    </div>
  );
}

function TagWidget({ tag, tagNodes, onClose, lm }) {
  const bg = lm ? '#f5f2ed' : '#1a1a1a'; const bd = lm ? '#ddd5c8' : '#333'; const tc = lm ? '#222' : '#e2ddd5'; const dim = lm ? '#888' : '#7a7670'; const gold = lm ? '#8a6b2a' : '#c9a86c';
  return (
    <div style={{ background: bg, border: `1px solid ${bd}`, borderRadius: 8, padding: '0.85rem', color: tc, boxShadow: '0 4px 16px rgba(0,0,0,0.15)', position: 'relative' }}>
      <button onClick={onClose} style={{ position: 'absolute', top: 4, right: 8, background: 'none', border: 'none', color: dim, cursor: 'pointer', fontSize: '1rem' }}>×</button>
      <div style={{ fontSize: '0.95rem', color: gold, fontStyle: 'italic', marginBottom: '0.3rem' }}>{tag}</div>
      {(tagNodes || []).map(n => (
        <div key={n.id} style={{ fontSize: '0.78rem', margin: '0.15rem 0' }}>{TYPE_ICONS[n.type]} {n.title}{n.author ? <span style={{ color: dim, fontSize: '0.68rem' }}> · {n.author}</span> : null}</div>
      ))}
    </div>
  );
}

const FONT = '18px "EB Garamond", Georgia, serif';
const FONT_BOLD = 'bold 18px "EB Garamond", Georgia, serif';
const LH = 30;
const TITLE_Y = 88;
const WIDGET_W = 250;
const NODE_WH = 280;
const TAG_WH = 160;

export default function EssayView() {
  const { essayId } = useParams();
  const [essay, setEssay] = useState(null);
  const [nodes, setNodes] = useState({});
  const [tags, setTags] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lm, setLm] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [W, setW] = useState(700);

  // Layout state
  const [linesState, setLinesState] = useState([]);
  const [mentionsState, setMentionsState] = useState([]);
  const [totalH, setTotalH] = useState(600);
  const [wbox, setWbox] = useState(null);

  useEffect(() => {
    setLoading(true);
    getPublicEssay(essayId).then(({ essay: e, nodes: n, tags: t }) => { setEssay(e); setNodes(n || {}); setTags(t || {}); }).catch(err => setError(err.message || 'Not found')).finally(() => setLoading(false));
  }, [essayId]);

  const segments = useMemo(() => essay ? parseContent(essay.content) : [], [essay]);

  // Build paragraphs: split on \n\n, each paragraph has its own text + mention ranges
  const paragraphs = useMemo(() => {
    // First flatten segments into one string with mention markers
    let full = ''; const allMentions = [];
    for (const s of segments) {
      if (s.type === 'text') full += s.text;
      else { const mk = ` ${s.display} `; allMentions.push({ start: full.length, end: full.length + mk.length, ...s }); full += mk; }
    }

    // Split into paragraphs by \n\n (double newline = paragraph break)
    const parts = full.split(/\n\n+/);
    const paras = [];
    let offset = 0;
    for (const raw of parts) {
      // Find this paragraph's position in the full text
      const idx = full.indexOf(raw, offset);
      const paraStart = idx >= 0 ? idx : offset;
      const paraEnd = paraStart + raw.length;
      // Clean single newlines within paragraph
      const text = raw.replace(/\n/g, ' ').trim();
      if (!text) { offset = paraEnd + 2; continue; }
      // Collect mentions within this paragraph, adjusting offsets
      const mentions = allMentions
        .filter(m => m.start >= paraStart && m.start < paraEnd)
        .map(m => ({ ...m, start: m.start - paraStart, end: m.end - paraStart }));
      paras.push({ text, mentions });
      offset = paraEnd + 2;
    }
    return paras;
  }, [segments]);

  // Keep these for backward compat in hit-testing
  const plainText = paragraphs.map(p => p.text).join(' ');
  const mentionRanges = []; // populated during layout

  const mctx = useRef(null);
  function mc() { if (!mctx.current) { const c = document.createElement('canvas'); mctx.current = c.getContext('2d'); } return mctx.current; }

  const PARA_GAP = 18; // vertical space between paragraphs

  function doLayout(maxW, wb) {
    const lines = []; const mentions = [];
    let y = TITLE_Y;
    const ctx = mc();

    for (const para of paragraphs) {
      if (!para.text) continue;

      let prep;
      try { prep = prepareWithSegments(para.text, FONT); } catch (_) { continue; }

      let cur = { segmentIndex: 0, graphemeIndex: 0 };
      let cp = 0; // char position within this paragraph

      while (true) {
        let lw = maxW, xo = 0;
        if (wb) {
          if ((y + LH) > wb.y && y < (wb.y + wb.h)) {
            if (wb.side === 'right') { lw = wb.x - 16; }
            else { xo = wb.x + wb.w + 16; lw = maxW - xo; }
            if (lw < 100) { lw = maxW; xo = 0; }
          }
        }
        const rng = layoutNextLineRange(prep, cur, lw);
        if (!rng) break;
        const ln = materializeLineRange(prep, rng);

        // Store char range for this line (paragraph-local)
        const ls = cp, le = cp + ln.text.length;

        // Build per-character mention map for this line
        const charMentions = new Array(ln.text.length).fill(null);
        for (const mr of para.mentions) {
          // Check if this mention overlaps this line's char range
          const overlapStart = Math.max(mr.start, ls);
          const overlapEnd = Math.min(mr.end, le);
          if (overlapStart < overlapEnd) {
            for (let ci = overlapStart - ls; ci < overlapEnd - ls; ci++) {
              charMentions[ci] = mr;
            }
          }
        }

        lines.push({ text: ln.text, x: xo, y, charMentions });

        // Track mention positions for click hit-testing
        // Use the first character of each mention on this line as the anchor
        for (const mr of para.mentions) {
          if (mr.start >= ls && mr.start < le) {
            ctx.font = FONT;
            const bx = ctx.measureText(ln.text.slice(0, mr.start - ls)).width;
            const mentionChars = ln.text.slice(mr.start - ls, Math.min(mr.end - ls, ln.text.length));
            const mw = ctx.measureText(mentionChars).width;
            mentions.push({ id: mr.id, type: mr.type, display: mr.display, label: mr.label, x: xo + bx, y, w: Math.max(mw, 20) });
          }
        }

        cp += ln.text.length; y += LH; cur = rng.end;
        if (y > 30000) break;
      }

      y += PARA_GAP; // gap between paragraphs
    }

    return { lines, mentions, totalH: y + 60 };
  }

  // Layout effect
  useEffect(() => {
    if (!essay || paragraphs.length === 0 || !wrapRef.current) return;
    const cw = wrapRef.current.offsetWidth; setW(cw);

    // Pass 1: full-width layout
    const p1 = doLayout(cw, null);
    if (!expandedId) { setLinesState(p1.lines); setMentionsState(p1.mentions); setTotalH(p1.totalH); setWbox(null); return; }

    // Find clicked mention from pass 1
    const cm = p1.mentions.find(m => m.id === expandedId);
    if (!cm) { setLinesState(p1.lines); setMentionsState(p1.mentions); setTotalH(p1.totalH); setWbox(null); return; }

    // Place widget opposite to the mention
    const wh = expandedId.startsWith('tag:') ? TAG_WH : NODE_WH;
    const onLeft = cm.x < cw * 0.5;
    const wb = { x: onLeft ? cw - WIDGET_W : 0, y: cm.y - 4, w: WIDGET_W, h: wh, side: onLeft ? 'right' : 'left' };

    // Pass 2: reflow around widget
    const p2 = doLayout(cw, wb);
    setLinesState(p2.lines); setMentionsState(p2.mentions); setTotalH(Math.max(p2.totalH, wb.y + wb.h + 60)); setWbox(wb);
  }, [essay, paragraphs, expandedId, W]);

  // Resize
  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver(() => { const w = wrapRef.current?.offsetWidth; if (w && Math.abs(w - W) > 5) setW(w); });
    ro.observe(wrapRef.current); return () => ro.disconnect();
  }, [W]);

  // Draw canvas — ALL text on canvas, mentions drawn in color + bold
  useEffect(() => {
    if (!canvasRef.current || linesState.length === 0) return;
    const canvas = canvasRef.current; const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = totalH * dpr;
    canvas.style.width = `${W}px`; canvas.style.height = `${totalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = lm ? '#faf8f5' : '#0d0d0d';
    const tc = lm ? '#2a2a2a' : '#e2ddd5';
    const nc = lm ? '#6b5020' : '#c9a86c';
    const tgc = lm ? '#4a7040' : '#b8d37a';

    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, totalH);

    // Title + summary
    if (essay) {
      ctx.font = '30px "EB Garamond", Georgia, serif'; ctx.fillStyle = tc; ctx.textAlign = 'left';
      ctx.fillText(essay.title || '', 0, 34);
      if (essay.summary) { ctx.font = 'italic 14px "EB Garamond", Georgia, serif'; ctx.fillStyle = lm ? '#777' : '#7a7670'; ctx.fillText(essay.summary, 0, 58); }
    }

    // Body lines — draw each line, coloring mention characters by index
    for (const line of linesState) {
      const hasMentions = line.charMentions && line.charMentions.some(m => m !== null);

      if (!hasMentions) {
        // Simple: no mentions on this line
        ctx.font = FONT; ctx.fillStyle = tc;
        ctx.fillText(line.text, line.x, line.y + 22);
      } else {
        // Draw character by character using the pre-computed charMentions array
        let cx = line.x;
        let prevInMention = false;
        for (let i = 0; i < line.text.length; i++) {
          const ch = line.text[i];
          const mr = line.charMentions[i];

          if (mr) {
            ctx.font = FONT_BOLD;
            ctx.fillStyle = mr.type === 'node' ? nc : tgc;
          } else {
            ctx.font = FONT;
            ctx.fillStyle = tc;
          }
          ctx.fillText(ch, cx, line.y + 22);
          cx += ctx.measureText(ch).width;
        }
      }
    }
  }, [linesState, mentionsState, lm, essay, W, totalH]);

  // Canvas click → hit test mentions
  const handleClick = useCallback((e) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const hit = mentionsState.find(m => cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + LH);
    if (hit) { setExpandedId(expandedId === hit.id ? null : hit.id); }
    else if (expandedId) { setExpandedId(null); }
  }, [mentionsState, expandedId]);

  // Cursor change on hover
  const handleMove = useCallback((e) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left; const cy = e.clientY - rect.top;
    const over = mentionsState.some(m => cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + LH);
    canvasRef.current.style.cursor = over ? 'pointer' : 'default';
  }, [mentionsState]);

  if (loading) return <div style={{ textAlign: 'center', padding: '4rem', fontFamily: '"EB Garamond", serif', color: '#777' }}>Loading...</div>;
  if (error) return <div style={{ textAlign: 'center', padding: '4rem', color: '#e05555', fontFamily: '"EB Garamond", serif' }}>{error}</div>;
  if (!essay) return null;

  return (
    <div style={{ minHeight: '100vh', background: lm ? '#faf8f5' : '#0d0d0d' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.5rem 1.5rem', position: 'sticky', top: 0, zIndex: 10, background: lm ? 'rgba(250,248,245,0.92)' : 'rgba(13,13,13,0.92)' }}>
        <a href={`/read/${essayId}`} style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.7rem', color: lm ? '#888' : '#7a7670', textDecoration: 'none', padding: '0.3rem 0.7rem', border: `1px solid ${lm ? '#ddd' : '#2a2a2a'}`, borderRadius: 4 }}>Simple view</a>
        <button onClick={() => setLm(!lm)} style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.75rem', color: lm ? '#888' : '#7a7670', background: 'none', border: '1px solid', borderColor: lm ? '#ddd' : '#2a2a2a', borderRadius: 4, padding: '0.3rem 0.7rem', cursor: 'pointer' }}>
          {lm ? '◗ Dark' : '◑ Light'}
        </button>
      </div>

      <div ref={wrapRef} style={{ maxWidth: 700, margin: '0 auto', padding: '1rem 1.5rem 4rem', position: 'relative' }}>
        <canvas ref={canvasRef} onClick={handleClick} onMouseMove={handleMove} style={{ display: 'block', width: '100%' }} />

        {expandedId && wbox && (
          <div style={{ position: 'absolute', left: wbox.x, top: wbox.y, width: wbox.w, zIndex: 5 }}>
            {expandedId.startsWith('tag:') ? (
              <TagWidget tag={expandedId.replace(/^tag:/, '')} tagNodes={tags[expandedId.replace(/^tag:/, '')] || []} onClose={() => setExpandedId(null)} lm={lm} />
            ) : (
              <NodeWidget node={nodes[expandedId]} onClose={() => setExpandedId(null)} lm={lm} />
            )}
          </div>
        )}
      </div>

      <div style={{ textAlign: 'center', padding: '2rem', fontFamily: '"DM Mono", monospace', fontSize: '0.65rem', color: lm ? '#bbb' : '#333', letterSpacing: '0.1em' }}>Written in Chapel</div>
    </div>
  );
}
