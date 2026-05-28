import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  getNodes,
  updateNode,
  getNode,
  getConversations,
  saveConversation,
  deleteConversation,
  generateConversationVisual,
  expandConversationAngle,
} from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_COLORS = {
  artwork: '#c9a86c', book: '#7ab8d3', poem: '#b8d37a', article: '#d3b87a',
  song: '#a89fd3', movie: '#d3a87a', tv: '#7ad3b8', quote: '#d37a7a',
};
const TYPE_ICONS = {
  artwork: '🖼', book: '📖', poem: '✦', article: '◈',
  song: '♪', movie: '◻', tv: '▣', quote: '❝',
};

function thumbUrl(url) {
  if (!url) return null;
  if (url.includes('covers.openlibrary.org')) return url.replace('-M.jpg', '-S.jpg');
  if (url.includes('books.google.com')) return url.replace(/zoom=\d/, 'zoom=1');
  return url;
}

// ─── Canvas image cache ────────────────────────────────────────────────────

const imgCache = {};

export default function Connect() {
  const { canWrite } = useAuth();
  const navigate = useNavigate();

  // ─── State ──────────────────────────────────────────────────────────────
  const [allNodes, setAllNodes] = useState([]);
  const [loadingNodes, setLoadingNodes] = useState(true);
  const [currentId, setCurrentId] = useState(null);
  const [topic, setTopic] = useState('');
  const [participants, setParticipants] = useState([]); // [{ id, node, angle, pulledQuotes }]
  const [userEssay, setUserEssay] = useState('');
  const [visual, setVisual] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lightMode, setLightMode] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [saved, setSaved] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Per-participant suggestions (from expandConversationAngle)
  const [suggestions, setSuggestions] = useState({}); // { [nodeId]: { suggestedTags, suggestedQuotes, summary, loading } }

  const canvasRef = useRef(null);
  const canvasWrapRef = useRef(null);
  const [canvasDims, setCanvasDims] = useState({ w: 800, h: 600 });

  // ─── Load nodes + saved conversations on mount ─────────────────────────
  useEffect(() => {
    getNodes({ slim: 1, limit: 1000 })
      .then(({ nodes }) => setAllNodes(nodes || []))
      .catch(() => {})
      .finally(() => setLoadingNodes(false));

    getConversations()
      .then(({ items }) => setSaved(items || []))
      .catch(() => {});
  }, []);

  // ─── Measure canvas ────────────────────────────────────────────────────
  useEffect(() => {
    function measure() {
      if (canvasWrapRef.current) {
        const rect = canvasWrapRef.current.getBoundingClientRect();
        setCanvasDims({ w: rect.width, h: Math.max(500, rect.width * 0.6) });
      }
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [visual]);

  // ─── Node search filter ────────────────────────────────────────────────
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    const taken = new Set(participants.map(p => p.id));
    const results = [];
    for (const n of allNodes) {
      if (taken.has(n.id)) continue;
      const hay = [
        n.title,
        n.author, n.artist, n.director, n.creator,
        ...(n.tags || []), ...(n.ideas || []),
      ].filter(Boolean).join(' ').toLowerCase();
      if (hay.includes(q)) results.push(n);
      if (results.length >= 12) break;
    }
    return results;
  }, [searchQuery, allNodes, participants]);

  // ─── Add / remove / update participants ────────────────────────────────
  function addParticipant(node) {
    setParticipants(prev => [
      ...prev,
      { id: node.id, node, angle: '', pulledQuotes: [] },
    ]);
    setSearchQuery('');
  }
  function removeParticipant(id) {
    setParticipants(prev => prev.filter(p => p.id !== id));
    setSuggestions(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }
  function updateAngle(id, angle) {
    setParticipants(prev => prev.map(p => p.id === id ? { ...p, angle } : p));
  }

  // ─── Expand an angle via Claude ────────────────────────────────────────
  async function handleExpandAngle(participant) {
    if (!participant.angle?.trim()) return;
    setSuggestions(prev => ({ ...prev, [participant.id]: { ...(prev[participant.id] || {}), loading: true } }));
    try {
      const result = await expandConversationAngle(participant.id, participant.angle);
      setSuggestions(prev => ({ ...prev, [participant.id]: { ...result, loading: false } }));
    } catch (err) {
      setSuggestions(prev => ({ ...prev, [participant.id]: { loading: false, error: err.message } }));
    }
  }

  // ─── Commit a suggested tag to source node ─────────────────────────────
  async function commitTag(participant, tag) {
    try {
      const { node: fresh } = await getNode(participant.id);
      const existingTags = fresh.tags || [];
      if (existingTags.includes(tag)) return;
      await updateNode(participant.id, { tags: [...existingTags, tag] });
      // Remove from suggestions to show it was committed
      setSuggestions(prev => {
        const s = prev[participant.id];
        if (!s) return prev;
        return {
          ...prev,
          [participant.id]: {
            ...s,
            suggestedTags: (s.suggestedTags || []).filter(t => t !== tag),
          },
        };
      });
    } catch (_) {}
  }

  async function commitQuote(participant, quote) {
    try {
      const { node: fresh } = await getNode(participant.id);
      const existingQuotes = fresh.quotes || [];
      if (existingQuotes.includes(quote)) return;
      await updateNode(participant.id, { metadata: { quotes: [...existingQuotes, quote] } });
      // Remember this was pulled in the conversation
      setParticipants(prev => prev.map(p =>
        p.id === participant.id
          ? { ...p, pulledQuotes: [...(p.pulledQuotes || []), quote] }
          : p
      ));
      setSuggestions(prev => {
        const s = prev[participant.id];
        if (!s) return prev;
        return {
          ...prev,
          [participant.id]: {
            ...s,
            suggestedQuotes: (s.suggestedQuotes || []).filter(q => q !== quote),
          },
        };
      });
    } catch (_) {}
  }

  // ─── Generate visual ───────────────────────────────────────────────────
  async function handleGenerate() {
    if (!topic.trim() || participants.length === 0 || generating) return;
    setGenerating(true);
    setError(null);
    setVisual(null);
    try {
      const payload = {
        topic: topic.trim(),
        participants: participants.map(p => ({ id: p.id, angle: p.angle || '' })),
        userEssay: userEssay || '',
      };
      const { visual: v } = await generateConversationVisual(payload);
      setVisual(v);
    } catch (err) {
      setError(err.message || 'Failed to generate visual');
    } finally {
      setGenerating(false);
    }
  }

  // ─── Save / load / delete conversations ───────────────────────────────
  async function handleSave() {
    if (!topic.trim() || participants.length === 0 || saving) return;
    setSaving(true);
    try {
      const body = {
        id: currentId,
        topic: topic.trim(),
        participants: participants.map(p => ({
          id: p.id,
          angle: p.angle || '',
          pulledQuotes: p.pulledQuotes || [],
        })),
        userEssay: userEssay || null,
        visual,
      };
      const { id } = await saveConversation(body);
      setCurrentId(id);
      const { items } = await getConversations();
      setSaved(items || []);
    } catch (err) {
      setError(err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function loadSaved(entry) {
    setCurrentId(entry.id);
    setTopic(entry.topic || '');
    setUserEssay(entry.userEssay || '');
    setVisual(entry.visual || null);
    setSelectedNode(null);
    setShowLibrary(false);
    setSuggestions({});

    const savedParts = entry.participants || [];
    if (savedParts.length === 0) {
      setParticipants([]);
      return;
    }

    // First populate with whatever we have from allNodes (fast)
    const nodeMap = new Map(allNodes.map(n => [n.id, n]));
    const initial = savedParts.map(p => ({
      id: p.id,
      node: nodeMap.get(p.id) || null,
      angle: p.angle || '',
      pulledQuotes: p.pulledQuotes || [],
    }));
    setParticipants(initial);

    // Then fetch any missing ones fresh from the server (handles race + slim-missing nodes)
    const missing = initial.filter(p => !p.node);
    if (missing.length > 0) {
      const fetched = await Promise.all(
        missing.map(async (p) => {
          try {
            const { node } = await getNode(p.id);
            return { id: p.id, node };
          } catch {
            return { id: p.id, node: { id: p.id, title: 'Unknown node', type: 'quote' } };
          }
        })
      );
      const fetchedMap = new Map(fetched.map(f => [f.id, f.node]));
      setParticipants(prev => prev.map(p =>
        p.node ? p : { ...p, node: fetchedMap.get(p.id) || p.node }
      ));
    }
  }

  async function handleDeleteSaved(id) {
    try {
      await deleteConversation(id);
      setSaved(prev => prev.filter(s => s.id !== id));
      if (currentId === id) {
        setCurrentId(null);
      }
    } catch (_) {}
  }

  function handleNew() {
    setCurrentId(null);
    setTopic('');
    setParticipants([]);
    setUserEssay('');
    setVisual(null);
    setSuggestions({});
    setError(null);
    setSelectedNode(null);
  }

  // ─── Canvas rendering ─────────────────────────────────────────────────
  useEffect(() => {
    if (!visual || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let stop = false;

    function draw() {
      if (stop) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvasDims.w, h = canvasDims.h;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Background
      ctx.fillStyle = lightMode ? '#f5f2ed' : '#0a0a0a';
      ctx.fillRect(0, 0, w, h);

      // Helper: pos in pixels
      const pos = (n) => ({
        x: (n.x || 0.5) * w,
        y: (n.y || 0.5) * h,
      });

      // Edges first (behind nodes)
      if (visual.edges) {
        for (const e of visual.edges) {
          const from = visual.nodes.find(n => n.id === e.from);
          const to = visual.nodes.find(n => n.id === e.to);
          if (!from || !to) continue;
          const p1 = pos(from), p2 = pos(to);
          ctx.strokeStyle = lightMode ? 'rgba(140,110,50,0.55)' : 'rgba(201,168,108,0.5)';
          ctx.lineWidth = 0.9;
          if (e.style === 'dashed') ctx.setLineDash([4, 4]);
          else if (e.style === 'dotted') ctx.setLineDash([1.5, 3]);
          else ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Label offset perpendicular
          if (e.label) {
            const dx = p2.x - p1.x, dy = p2.y - p1.y;
            const len = Math.sqrt(dx * dx + dy * dy);
            if (len > 10) {
              const nx = -dy / len, ny = dx / len;
              const mx = (p1.x + p2.x) / 2 + nx * 8;
              const my = (p1.y + p2.y) / 2 + ny * 8;
              ctx.font = '9px "DM Mono", monospace';
              ctx.fillStyle = lightMode ? 'rgba(100,80,30,0.8)' : 'rgba(201,168,108,0.7)';
              ctx.textAlign = 'center';
              ctx.fillText(e.label, mx, my);
            }
          }
        }
      }

      // Annotations
      if (visual.annotations) {
        for (const a of visual.annotations) {
          const p = pos(a);
          const isTitle = a.style === 'title';
          const isEmphasis = a.style === 'emphasis';
          if (isTitle) {
            ctx.font = 'italic 18px "EB Garamond", serif';
            ctx.fillStyle = lightMode ? 'rgba(30,30,30,0.9)' : 'rgba(226,221,213,0.9)';
          } else if (isEmphasis) {
            ctx.font = 'italic 14px "EB Garamond", serif';
            ctx.fillStyle = lightMode ? 'rgba(140,110,50,0.85)' : 'rgba(201,168,108,0.85)';
          } else {
            ctx.font = '10px "DM Mono", monospace';
            ctx.fillStyle = lightMode ? 'rgba(100,90,60,0.7)' : 'rgba(201,168,108,0.55)';
          }
          ctx.textAlign = 'center';
          // Wrap long text
          const maxWidth = w * 0.4;
          const words = (a.text || '').split(/\s+/);
          let line = '';
          let lineY = p.y;
          const lineHeight = isTitle ? 22 : isEmphasis ? 18 : 13;
          for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > maxWidth && line) {
              ctx.fillText(line, p.x, lineY);
              line = word;
              lineY += lineHeight;
            } else {
              line = test;
            }
          }
          if (line) ctx.fillText(line, p.x, lineY);
        }
      }

      // Nodes
      for (const n of visual.nodes) {
        const nodeData = participants.find(p => p.id === n.id)?.node || { type: 'quote' };
        const color = TYPE_COLORS[nodeData.type] || '#888';
        const isSel = selectedNode?.id === n.id;
        const p = pos(n);
        const baseR = 22 * (n.size || 1);

        // Glow
        const outerR = baseR * (isSel ? 2.0 : 1.5);
        ctx.fillStyle = color + (lightMode ? (isSel ? '40' : '22') : (isSel ? '55' : '30'));
        ctx.beginPath();
        ctx.arc(p.x, p.y, outerR, 0, Math.PI * 2);
        ctx.fill();

        // Image or dot
        const coverUrl = thumbUrl(nodeData.imageUrl || nodeData.coverUrl);
        if (nodeData.type === 'artwork' && coverUrl) {
          const imgR = baseR;
          const cached = imgCache[coverUrl];
          const img = cached === 'error' ? null : (cached?.complete && cached?.naturalWidth > 0 ? cached : null);
          if (!img && !cached) {
            const newImg = new Image();
            newImg.onload = () => { imgCache[coverUrl] = newImg; };
            newImg.onerror = () => { imgCache[coverUrl] = 'error'; };
            newImg.src = coverUrl;
            imgCache[coverUrl] = newImg;
          }
          if (img) {
            try {
              ctx.save();
              ctx.beginPath();
              ctx.arc(p.x, p.y, imgR, 0, Math.PI * 2);
              ctx.clip();
              ctx.drawImage(img, p.x - imgR, p.y - imgR, imgR * 2, imgR * 2);
              ctx.restore();
            } catch (_) { ctx.restore(); }
            ctx.strokeStyle = color + '88';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, imgR, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = color + '99';
            ctx.beginPath();
            ctx.arc(p.x, p.y, baseR * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = lightMode ? (isSel ? '#222' : '#444') : (isSel ? '#fff' : '#fffbe8');
          ctx.beginPath();
          ctx.arc(p.x, p.y, baseR * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        if (isSel) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, outerR + 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Title label
        ctx.font = 'italic 12px "EB Garamond", serif';
        ctx.fillStyle = lightMode ? 'rgba(30,30,30,0.9)' : 'rgba(226,221,213,0.92)';
        ctx.textAlign = 'center';
        const title = (nodeData.title || '').slice(0, 32);
        ctx.fillText(title, p.x, p.y + outerR + 14);

        // Node's "line" — poetic contribution to the conversation
        if (n.line) {
          ctx.font = 'italic 10px "EB Garamond", serif';
          ctx.fillStyle = lightMode ? 'rgba(100,80,30,0.9)' : 'rgba(201,168,108,0.85)';
          // Wrap the line
          const maxWidth = 200;
          const words = n.line.split(/\s+/);
          let line = '';
          let lineY = p.y + outerR + 28;
          for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > maxWidth && line) {
              ctx.fillText(line, p.x, lineY);
              line = word;
              lineY += 13;
            } else {
              line = test;
            }
          }
          if (line) ctx.fillText(line, p.x, lineY);
        }
      }

      // Title + subtitle at top
      if (visual.title) {
        ctx.font = 'italic 20px "EB Garamond", serif';
        ctx.fillStyle = lightMode ? '#8a6b2a' : '#c9a86c';
        ctx.textAlign = 'center';
        ctx.fillText(visual.title, w / 2, 30);
      }
      if (visual.subtitle) {
        ctx.font = 'italic 12px "EB Garamond", serif';
        ctx.fillStyle = lightMode ? 'rgba(100,90,60,0.8)' : 'rgba(122,118,112,0.9)';
        ctx.textAlign = 'center';
        ctx.fillText(visual.subtitle, w / 2, 50);
      }
    }

    draw();
    const interval = setInterval(draw, 600); // catch image loads
    const timeout = setTimeout(() => clearInterval(interval), 12000);

    return () => {
      stop = true;
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [visual, canvasDims, lightMode, selectedNode, participants]);

  // ─── Canvas click → hit test for node selection ───────────────────────
  const handleCanvasClick = useCallback((e) => {
    if (!visual || !visual.nodes) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const w = canvasDims.w, h = canvasDims.h;
    let hit = null;
    for (const n of visual.nodes) {
      const px = (n.x || 0.5) * w;
      const py = (n.y || 0.5) * h;
      const baseR = 22 * (n.size || 1);
      const outerR = baseR * 1.5;
      const dx = cx - px, dy = cy - py;
      if (dx * dx + dy * dy < outerR * outerR) {
        hit = n;
        break;
      }
    }
    setSelectedNode(hit ? {
      id: hit.id,
      line: hit.line,
      node: participants.find(p => p.id === hit.id)?.node,
      angle: participants.find(p => p.id === hit.id)?.angle,
    } : null);
  }, [visual, canvasDims, participants]);

  // ─── Render ────────────────────────────────────────────────────────────
  return (
    <div className="page connect-page">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title">Connect</h1>
          <p className="page-subtitle">Put works in conversation</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={handleNew}>New</button>
          {saved.length > 0 && (
            <button className="btn btn-ghost" onClick={() => setShowLibrary(!showLibrary)}>
              {showLibrary ? 'Close' : `Saved (${saved.length})`}
            </button>
          )}
        </div>
      </div>

      {/* Topic */}
      <div style={{ marginBottom: '1.5rem' }}>
        <label className="form-label">The uniting topic</label>
        <input
          className="connect-topic-input"
          value={topic}
          onChange={e => setTopic(e.target.value)}
          placeholder="What holds them together?"
        />
      </div>

      {/* Node picker */}
      <div className="connect-picker">
        <label className="form-label">Add works to the conversation</label>
        <div style={{ position: 'relative' }}>
          <input
            className="form-input"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={loadingNodes ? 'Loading...' : 'Search by title, author, tag, or idea...'}
            disabled={loadingNodes}
          />
          {searchResults.length > 0 && (
            <div className="connect-search-results">
              {searchResults.map(n => (
                <button
                  key={n.id}
                  className="connect-search-result"
                  onClick={() => addParticipant(n)}
                >
                  <span style={{ fontSize: '0.85rem', marginRight: '0.4rem' }}>{TYPE_ICONS[n.type] || '○'}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <div className="connect-search-result-title">{n.title}</div>
                    {(n.author || n.artist || n.director || n.creator) && (
                      <div className="connect-search-result-sub">{n.author || n.artist || n.director || n.creator}</div>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Participants */}
      {participants.length > 0 && (
        <div className="connect-participants">
          {participants.map(p => {
            const s = suggestions[p.id];
            const cover = thumbUrl(p.node?.imageUrl || p.node?.coverUrl);
            return (
              <div key={p.id} className="connect-participant-card">
                <div className="connect-participant-header">
                  {cover ? (
                    <img src={cover} alt="" className="connect-participant-thumb" />
                  ) : (
                    <div className="connect-participant-thumb connect-participant-placeholder">
                      {TYPE_ICONS[p.node?.type] || '○'}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="connect-participant-type">
                      {TYPE_ICONS[p.node?.type]} {p.node?.type}
                    </div>
                    <div className="connect-participant-title">
                      <Link to={`/node/${p.id}`} className="connect-participant-link">{p.node?.title}</Link>
                    </div>
                    {(p.node?.author || p.node?.artist || p.node?.director || p.node?.creator) && (
                      <div className="connect-participant-sub">
                        {p.node.author || p.node.artist || p.node.director || p.node.creator}
                      </div>
                    )}
                  </div>
                  <button
                    className="connect-participant-remove"
                    onClick={() => removeParticipant(p.id)}
                    title="Remove from conversation"
                  >×</button>
                </div>

                <textarea
                  className="connect-angle-textarea"
                  value={p.angle}
                  onChange={e => updateAngle(p.id, e.target.value)}
                  placeholder="What does this work contribute to the conversation?"
                  rows={3}
                />

                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: '0.72rem', padding: '0.3rem 0.7rem' }}
                    onClick={() => handleExpandAngle(p)}
                    disabled={!p.angle?.trim() || s?.loading}
                  >
                    {s?.loading ? 'Thinking...' : 'Suggest quotes & tags'}
                  </button>
                  {s?.summary && (
                    <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.8rem', color: 'var(--gold-dim)' }}>
                      {s.summary}
                    </span>
                  )}
                </div>

                {(s?.suggestedTags?.length > 0 || s?.suggestedQuotes?.length > 0) && (
                  <div className="connect-suggestions">
                    {s.suggestedTags?.length > 0 && (
                      <div style={{ marginBottom: '0.4rem' }}>
                        <div className="connect-suggestions-label">Tags</div>
                        <div className="tags">
                          {s.suggestedTags.map(t => (
                            <button
                              key={t}
                              className="tag connect-suggestion-chip"
                              onClick={() => commitTag(p, t)}
                              title="Click to add to this node"
                            >
                              + {t}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {s.suggestedQuotes?.length > 0 && (
                      <div>
                        <div className="connect-suggestions-label">Quotes</div>
                        {s.suggestedQuotes.map((q, i) => (
                          <div key={i} className="connect-suggestion-quote">
                            <blockquote>{q}</blockquote>
                            <button
                              className="btn btn-ghost"
                              style={{ fontSize: '0.65rem', padding: '0.2rem 0.5rem', marginLeft: '0.4rem' }}
                              onClick={() => commitQuote(p, q)}
                            >+ add</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {p.pulledQuotes?.length > 0 && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <div className="connect-suggestions-label">Pulled for this conversation</div>
                    {p.pulledQuotes.map((q, i) => (
                      <blockquote key={i} style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.78rem', color: 'var(--text-dim)', borderLeft: '2px solid var(--gold-dim)', paddingLeft: '0.6rem', margin: '0.3rem 0' }}>
                        {q}
                      </blockquote>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* User essay */}
      {participants.length > 0 && (
        <div style={{ marginTop: '1.5rem' }}>
          <label className="form-label">Write how they speak to each other <span className="date-optional">optional</span></label>
          <textarea
            className="form-input"
            rows={6}
            value={userEssay}
            onChange={e => setUserEssay(e.target.value)}
            placeholder="Your essay on how these works fit together..."
            style={{ fontFamily: 'var(--font-serif)', fontSize: '0.95rem', lineHeight: 1.6, resize: 'vertical' }}
          />
        </div>
      )}

      {/* Action bar */}
      {participants.length > 0 && topic.trim() && (
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className="btn btn-primary"
            onClick={handleGenerate}
            disabled={generating || !canWrite}
            title={!canWrite ? 'Sign in to generate' : undefined}
          >
            {generating ? 'Thinking...' : 'Visualize conversation'}
          </button>
          <button
            className="btn btn-ghost"
            onClick={handleSave}
            disabled={saving || !canWrite}
            title={!canWrite ? 'Sign in to save' : undefined}
          >
            {saving ? 'Saving...' : currentId ? 'Save changes' : 'Save conversation'}
          </button>
          {visual && (
            <button className="btn btn-ghost" onClick={() => setLightMode(!lightMode)} style={{ fontSize: '0.8rem' }}>
              {lightMode ? '◗ Dark' : '◑ Light'}
            </button>
          )}
        </div>
      )}

      {error && <div className="error-msg" style={{ marginTop: '0.75rem' }}>{error}</div>}

      {/* Visual canvas */}
      {visual && (
        <div className="connect-canvas-wrap" ref={canvasWrapRef} style={{ marginTop: '2rem' }}>
          <canvas
            ref={canvasRef}
            className="connect-canvas"
            onClick={handleCanvasClick}
            style={{ cursor: 'pointer', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}
          />

          {/* Node preview panel */}
          {selectedNode?.node && (
            <div className="map-preview-panel">
              <button className="map-preview-close" onClick={() => setSelectedNode(null)}>×</button>
              <div className="map-preview-content">
                {(selectedNode.node.imageUrl || selectedNode.node.coverUrl) && (
                  <img
                    src={thumbUrl(selectedNode.node.imageUrl || selectedNode.node.coverUrl)}
                    alt=""
                    className="map-preview-cover"
                  />
                )}
                <div className="map-preview-info">
                  <div className="map-preview-type">
                    {TYPE_ICONS[selectedNode.node.type]} {selectedNode.node.type}
                  </div>
                  <div className="map-preview-title">{selectedNode.node.title}</div>
                  {(selectedNode.node.author || selectedNode.node.artist || selectedNode.node.director || selectedNode.node.creator) && (
                    <div className="map-preview-sub">
                      {selectedNode.node.author || selectedNode.node.artist || selectedNode.node.director || selectedNode.node.creator}
                    </div>
                  )}
                  {selectedNode.angle && (
                    <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: '0.35rem', lineHeight: 1.45 }}>
                      {selectedNode.angle}
                    </div>
                  )}
                  <Link to={`/node/${selectedNode.id}`} className="map-preview-link">Open →</Link>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Saved library panel */}
      {showLibrary && (
        <div className="viz-library-panel" style={{ position: 'fixed', top: '80px', right: '1rem', zIndex: 30 }}>
          <div className="viz-library-title">Saved conversations</div>
          {saved.map((entry) => (
            <div key={entry.id} className="viz-library-item">
              <button className="viz-library-item-btn" onClick={() => loadSaved(entry)}>
                <div className="viz-library-item-prompt">{entry.topic}</div>
                <div className="viz-library-item-date">
                  {entry.participants?.length || 0} works
                </div>
              </button>
              <button className="viz-library-item-del" onClick={() => handleDeleteSaved(entry.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
