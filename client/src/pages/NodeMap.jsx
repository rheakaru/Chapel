import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getNodes } from '../api.js';
import { processKeyword, shouldExclude, MIN_COUNT } from '../keywordRules.js';

const TYPE_COLORS = {
  artwork: '#c9a86c',
  book:    '#7ab8d3',
  poem:    '#b8d37a',
  article: '#d3b87a',
  song:    '#a89fd3',
  movie:   '#d3a87a',
  tv:      '#7ad3b8',
  quote:   '#d37a7a',
};

const TYPE_ICONS = { artwork: '🖼', book: '📖', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

// ─── Thumbnail helper ───────────────────────────────────────────────────────

function thumbUrl(url) {
  if (!url) return null;
  // Open Library: use small thumbnail
  if (url.includes('covers.openlibrary.org')) return url.replace('-M.jpg', '-S.jpg');
  // Google Books: smallest zoom
  if (url.includes('books.google.com')) return url.replace(/zoom=\d/, 'zoom=1');
  // Firebase Storage: append resize transform if available, otherwise use as-is
  // These are already reasonably sized from the upload step
  return url;
}

function extractKeywords(rawNodes) {
  const freq = {};
  function add(raw) {
    if (!raw) return;
    const kw = processKeyword(raw);
    if (kw) freq[kw] = (freq[kw] || 0) + 1;
  }
  for (const n of rawNodes) {
    // Tags & ideas (process as whole phrases, not split)
    (n.tags || []).forEach(t => add(t));
    (n.ideas || []).forEach(t => add(t));
    // Creator fields
    if (n.author) add(n.author);
    if (n.artist) add(n.artist);
    if (n.director) add(n.director);
    if (n.creator) add(n.creator);
    // Country, genres
    if (n.country) add(n.country);
    (n.genres || []).forEach(g => add(g));
    // Type
    add(n.type);
    // Words from title
    (n.title || '').split(/\s+/).forEach(w => add(w));
    // Words from notes (strip HTML)
    if (n.notes) {
      n.notes.replace(/<[^>]+>/g, ' ').split(/\s+/).forEach(w => add(w));
    }
  }
  return Object.entries(freq).filter(([, c]) => c >= MIN_COUNT).sort((a, b) => b[1] - a[1]);
}

function buildGraph(rawNodes, hiddenTags) {
  const graphNodes = rawNodes.map(n => {
    const kws = new Set();
    function addKw(raw) {
      const kw = processKeyword(raw);
      if (kw) kws.add(kw);
    }
    (n.tags || []).forEach(addKw);
    (n.ideas || []).forEach(addKw);
    if (n.author) addKw(n.author);
    if (n.artist) addKw(n.artist);
    if (n.director) addKw(n.director);
    if (n.creator) addKw(n.creator);
    if (n.country) addKw(n.country);
    (n.genres || []).forEach(addKw);
    addKw(n.type);
    (n.title || '').split(/\s+/).forEach(addKw);
    if (n.notes) {
      n.notes.replace(/<[^>]+>/g, ' ').split(/\s+/).forEach(addKw);
    }

    // Extract year as a number
    let year = n.year ? Number(n.year) : null;
    if (year && (year < 100 || year > 2100)) year = null;

    return {
      id: n.id,
      label: n.title,
      type: n.type,
      color: TYPE_COLORS[n.type] || '#888',
      val: 4,
      year,
      creator: n.artist || n.author || n.director || n.creator || null,
      tags: n.tags || [],
      coverUrl: thumbUrl(n.imageUrl || n.coverUrl || null),
      notes: n.notes || '',
      keywords: kws,
    };
  });

  const links = [];
  const seen = new Set();
  for (let i = 0; i < rawNodes.length; i++) {
    for (let j = i + 1; j < rawNodes.length; j++) {
      const a = rawNodes[i]; const b = rawNodes[j];
      const aTags = new Set(a.tags || []);
      const sharedTags = (b.tags || []).filter(t => aTags.has(t) && (!hiddenTags || !hiddenTags.has(t)));
      if (sharedTags.length > 0) {
        const key = [a.id, b.id].sort().join('--');
        if (!seen.has(key)) {
          seen.add(key);
          links.push({ source: a.id, target: b.id, strength: sharedTags.length, sharedTags });
        }
      }
    }
  }

  // Also add explicit connections from the connections field
  const nodeIdSet = new Set(graphNodes.map(n => n.id));
  for (const n of rawNodes) {
    if (n.connections) {
      for (const c of n.connections) {
        if (!nodeIdSet.has(c.targetId)) continue;
        const key = [n.id, c.targetId].sort().join('--');
        if (!seen.has(key)) {
          seen.add(key);
          links.push({ source: n.id, target: c.targetId, strength: 2, sharedTags: [c.label] });
        }
      }
    }
  }

  return { nodes: graphNodes, links };
}

const EMBED_KEYWORDS_PREVIEW = 15;

export default function NodeMap({ embed = false }) {
  const containerRef = useRef(null);
  const graphRef = useRef(null);
  const [rawNodes, setRawNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ForceGraph, setForceGraph] = useState(null);
  const [dims, setDims] = useState({ w: 800, h: 600 });

  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedLink, setSelectedLink] = useState(null);
  const [hiddenTypes, setHiddenTypes] = useState(new Set());
  const [hiddenTags, setHiddenTags] = useState(new Set());
  const [activeKeywords, setActiveKeywords] = useState(new Set());
  const [filterMode, setFilterMode] = useState('any');
  const [keywordSearch, setKeywordSearch] = useState('');
  const [showAllKeywords, setShowAllKeywords] = useState(false);

  // Year slider state
  const [yearRange, setYearRange] = useState(null); // [min, max] or null = no filter
  const [yearSlider, setYearSlider] = useState(null); // current selected year or null

  useEffect(() => {
    getNodes({ limit: 1000 }).then(({ nodes: n }) => setRawNodes(n)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    import('react-force-graph-2d').then(m => setForceGraph(() => m.default));
  }, []);

  useEffect(() => {
    function measure() {
      if (containerRef.current) {
        const ch = containerRef.current.offsetHeight || window.innerHeight;
        const cw = containerRef.current.offsetWidth || window.innerWidth;
        if (embed) {
          // Column layout: canvas spans full width, ~58% of height; rest is filter strip
          setDims({ w: cw, h: Math.max(220, Math.round(ch * 0.58)) });
        } else {
          const sidebarW = 220;
          setDims({ w: Math.max(400, cw - sidebarW), h: ch || (window.innerHeight - 52) });
        }
      }
    }
    measure();
    // Measure again after a tick (CSS layout may not be settled on first paint)
    const t = setTimeout(measure, 100);
    window.addEventListener('resize', measure);
    // Also use ResizeObserver for more reliable sizing
    let ro;
    if (containerRef.current) {
      ro = new ResizeObserver(measure);
      ro.observe(containerRef.current);
    }
    return () => { clearTimeout(t); window.removeEventListener('resize', measure); if (ro) ro.disconnect(); };
  }, [embed]);

  useEffect(() => {
    if (!graphRef.current) return;
    const fg = graphRef.current;
    fg.d3Force('charge').strength(-120).distanceMax(300);
    fg.d3Force('link').distance(link => 50 + 30 / (link.strength || 1));
    fg.d3ReheatSimulation();
  }, [ForceGraph, rawNodes]);

  const visibleNodes = useMemo(() =>
    hiddenTypes.size === 0 ? rawNodes : rawNodes.filter(n => !hiddenTypes.has(n.type)),
    [rawNodes, hiddenTypes]
  );
  const graph = useMemo(() => buildGraph(visibleNodes, hiddenTags), [visibleNodes, hiddenTags]);
  const keywords = useMemo(() => extractKeywords(visibleNodes), [visibleNodes]);

  // Compute year bounds
  const yearBounds = useMemo(() => {
    let min = Infinity, max = -Infinity;
    for (const n of graph.nodes) {
      if (n.year) {
        if (n.year < min) min = n.year;
        if (n.year > max) max = n.year;
      }
    }
    if (min === Infinity) return null;
    return [min, max];
  }, [graph.nodes]);

  const filteredKeywords = useMemo(() => {
    if (!keywordSearch.trim()) return keywords;
    const q = keywordSearch.toLowerCase();
    return keywords.filter(([kw]) => kw.includes(q));
  }, [keywords, keywordSearch]);

  // Matching node IDs (keywords + year)
  const matchingNodeIds = useMemo(() => {
    const hasKeywords = activeKeywords.size > 0;
    const hasYear = yearSlider !== null;
    if (!hasKeywords && !hasYear) return null;

    const ids = new Set();
    const kws = [...activeKeywords];
    for (const gn of graph.nodes) {
      let kwMatch = true;
      if (hasKeywords) {
        if (filterMode === 'any') {
          kwMatch = kws.some(kw => gn.keywords.has(kw));
        } else {
          kwMatch = kws.every(kw => gn.keywords.has(kw));
        }
      }
      let yearMatch = true;
      if (hasYear) {
        yearMatch = gn.year === yearSlider;
      }
      // If both filters active, node must match both
      if (hasKeywords && hasYear) {
        if (kwMatch && yearMatch) ids.add(gn.id);
      } else if (hasKeywords) {
        if (kwMatch) ids.add(gn.id);
      } else {
        if (yearMatch) ids.add(gn.id);
      }
    }
    return ids;
  }, [activeKeywords, filterMode, yearSlider, graph.nodes]);

  function toggleType(type) {
    setHiddenTypes(prev => { const next = new Set(prev); if (next.has(type)) next.delete(type); else next.add(type); return next; });
  }
  function toggleKeyword(kw) {
    setActiveKeywords(prev => { const next = new Set(prev); if (next.has(kw)) next.delete(kw); else next.add(kw); return next; });
  }
  function toggleHideTag(kw) {
    setHiddenTags(prev => { const next = new Set(prev); if (next.has(kw)) next.delete(kw); else next.add(kw); return next; });
  }
  function exportKeywords() {
    const text = keywords.map(([kw, count]) => `${kw} (${count})`).join('\n');
    navigator.clipboard.writeText(text).then(() => alert(`${keywords.length} keywords copied to clipboard.`));
  }

  const handleNodeClick = useCallback((node) => { setSelectedNode(node); setSelectedLink(null); }, []);
  const handleNodeDoubleClick = useCallback((node) => { node.fx = undefined; node.fy = undefined; }, []);
  const handleNodeDragEnd = useCallback((node) => { node.fx = node.x; node.fy = node.y; }, []);
  const handleLinkClick = useCallback((link) => { setSelectedLink(link); setSelectedNode(null); }, []);
  const handleBackgroundClick = useCallback(() => { setSelectedNode(null); setSelectedLink(null); }, []);

  // ─── Paint node ────────────────────────────────────────────────────────

  const paintNode = useCallback((node, ctx, globalScale) => {
    const x = node.x, y = node.y;
    if (!isFinite(x) || !isFinite(y)) return;

    const baseR = node.val + 2;
    const color = node.color;

    const isFiltered = matchingNodeIds !== null;
    const isMatch = !isFiltered || matchingNodeIds.has(node.id);
    const isSelected = selectedNode?.id === node.id;
    const isLinked = selectedLink && (
      (selectedLink.source?.id || selectedLink.source) === node.id ||
      (selectedLink.target?.id || selectedLink.target) === node.id
    );

    const dimmed = isFiltered && !isMatch;
    const highlighted = isSelected || isLinked;

    // Simple glow — flat colored circle, no shadowBlur, no gradients, no images
    const outerR = baseR * (highlighted ? 2.2 : 1.6);
    const glowAlpha = dimmed ? '08' : highlighted ? '44' : '22';
    ctx.fillStyle = color + glowAlpha;
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, 2 * Math.PI);
    ctx.fill();

    // Bright core dot (same for all types)
    ctx.fillStyle = dimmed ? 'rgba(255,251,232,0.08)' : highlighted ? '#fff' : '#fffbe8';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, baseR * (highlighted ? 0.4 : 0.3)), 0, 2 * Math.PI);
    ctx.fill();

    // Selection ring
    if (highlighted) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, outerR + 2, 0, 2 * Math.PI);
      ctx.stroke();
    }

    // Label — only at high zoom or for selected nodes
    if (globalScale > 1.8 || highlighted) {
      const fontSize = highlighted ? Math.max(8, 12 / globalScale) : Math.max(6, 10 / globalScale);
      ctx.font = `italic ${fontSize}px EB Garamond, serif`;
      ctx.fillStyle = dimmed ? 'rgba(226,221,213,0.08)' : highlighted ? 'rgba(226,221,213,0.9)' : 'rgba(226,221,213,0.5)';
      ctx.textAlign = 'center';
      ctx.fillText(node.label.slice(0, 24), x, y + outerR + fontSize + 1);
    }
  }, [matchingNodeIds, selectedNode, selectedLink]);

  // ─── Paint link ────────────────────────────────────────────────────────

  const paintLink = useCallback((link, ctx) => {
    const sx = link.source?.x, sy = link.source?.y;
    const tx = link.target?.x, ty = link.target?.y;
    if (!isFinite(sx) || !isFinite(sy) || !isFinite(tx) || !isFinite(ty)) return;

    const isSelected = selectedLink &&
      ((selectedLink.source?.id || selectedLink.source) === (link.source?.id || link.source)) &&
      ((selectedLink.target?.id || selectedLink.target) === (link.target?.id || link.target));

    const isFiltered = matchingNodeIds !== null;
    const sourceMatch = !isFiltered || matchingNodeIds.has(link.source?.id || link.source);
    const targetMatch = !isFiltered || matchingNodeIds.has(link.target?.id || link.target);
    const dimmed = isFiltered && (!sourceMatch || !targetMatch);

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = isSelected ? 'rgba(201,168,108,0.7)' : dimmed ? 'rgba(201,168,108,0.04)' : 'rgba(201,168,108,0.18)';
    ctx.lineWidth = isSelected ? 1.5 : 0.5;
    ctx.stroke();
  }, [matchingNodeIds, selectedLink]);

  if (loading) return <div className="loading" style={{ paddingTop: '4rem' }}>reading the stars...</div>;

  const previewNode = selectedNode ? graph.nodes.find(n => n.id === selectedNode.id) || selectedNode : null;

  const keywordsTruncated = embed && !showAllKeywords && !keywordSearch.trim()
    && filteredKeywords.length > EMBED_KEYWORDS_PREVIEW;
  const visibleKeywords = keywordsTruncated
    ? filteredKeywords.slice(0, EMBED_KEYWORDS_PREVIEW)
    : filteredKeywords;

  return (
    <div className={`map-page${embed ? ' embed' : ''}`} ref={containerRef}>
      <div
        className={`map-canvas-area${embed ? ' embed' : ''}`}
        style={embed ? undefined : { width: `calc(100% - 220px)`, height: '100%' }}
      >
        {ForceGraph && graph.nodes.length > 0 ? (
          <ForceGraph
            ref={graphRef}
            graphData={graph}
            width={dims.w}
            height={dims.h}
            backgroundColor="#0a0a0a"
            nodeCanvasObject={paintNode}
            nodeCanvasObjectMode={() => 'replace'}
            linkCanvasObject={paintLink}
            linkCanvasObjectMode={() => 'replace'}
            onNodeClick={handleNodeClick}
            onNodeDragEnd={handleNodeDragEnd}
            onLinkClick={handleLinkClick}
            onBackgroundClick={handleBackgroundClick}
            enableNodeDrag={true}
            nodeLabel={node => {
              const parts = [node.label];
              if (node.creator) parts.push(node.creator);
              if (node.year) parts.push(String(node.year));
              return parts.join(' · ');
            }}
            d3AlphaDecay={0.025}
            d3VelocityDecay={0.3}
            cooldownTicks={150}
          />
        ) : (
          <div className="empty-state" style={{ paddingTop: '6rem' }}>
            Light nodes in your chapel to see your constellation form.
          </div>
        )}

        {/* Node preview panel */}
        {previewNode && (
          <div className="map-preview-panel">
            <button className="map-preview-close" onClick={() => setSelectedNode(null)}>x</button>
            <div className="map-preview-content">
              {previewNode.coverUrl && (
                <img src={previewNode.coverUrl} alt="" className="map-preview-cover" />
              )}
              <div className="map-preview-info">
                <div className="map-preview-type">{TYPE_ICONS[previewNode.type]} {previewNode.type}</div>
                <div className="map-preview-title">{previewNode.label}</div>
                {previewNode.creator && <div className="map-preview-sub">{previewNode.creator}</div>}
                {previewNode.year && <div className="map-preview-sub">{previewNode.year}</div>}
                {previewNode.tags.length > 0 && (
                  <div className="map-preview-tags">
                    {previewNode.tags.slice(0, 6).map(t => <span key={t} className="tag">{t}</span>)}
                  </div>
                )}
                <Link to={`/node/${previewNode.id}`} className="map-preview-link">Open →</Link>
              </div>
            </div>
          </div>
        )}

        {/* Link preview panel */}
        {selectedLink && !selectedNode && (
          <div className="map-preview-panel">
            <button className="map-preview-close" onClick={() => setSelectedLink(null)}>x</button>
            <div className="map-preview-content">
              <div className="map-preview-info" style={{ flex: 1 }}>
                <div className="map-preview-type">connection</div>
                <div className="map-preview-title" style={{ fontSize: '0.95rem' }}>
                  {selectedLink.source?.label || '?'} <span style={{ color: 'var(--gold-dim)', margin: '0 0.3rem' }}>↔</span> {selectedLink.target?.label || '?'}
                </div>
                <div className="map-preview-tags" style={{ marginTop: '0.4rem' }}>
                  {(selectedLink.sharedTags || []).map(t => <span key={t} className="tag">{t}</span>)}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="constellation-quote">
          You didn't plan this shape. But look.
        </div>
      </div>

      {/* ─── Right sidebar ──────────────────────────────────────────────── */}
      <div className={`map-sidebar${embed ? ' embed' : ''}`}>
        {/* Type legend */}
        <div className="map-sidebar-section">
          {Object.entries(TYPE_COLORS).map(([type, color]) => {
            const hidden = hiddenTypes.has(type);
            return (
              <div key={type} className={`map-legend-item map-legend-toggle ${hidden ? 'hidden-type' : ''}`}
                onClick={() => toggleType(type)}>
                <div className="map-legend-dot" style={{
                  background: hidden ? 'var(--surface-2)' : color,
                  boxShadow: hidden ? 'none' : `0 0 4px ${color}`,
                  border: hidden ? '1px solid var(--border)' : 'none',
                }} />
                <span style={{ opacity: hidden ? 0.35 : 1, flex: 1 }}>{type}</span>
                <span style={{ opacity: hidden ? 0.25 : 0.5, fontSize: '0.6rem' }}>{rawNodes.filter(n => n.type === type).length}</span>
              </div>
            );
          })}
        </div>

        {/* Year slider */}
        {yearBounds && (
          <div className="map-sidebar-section" style={{ marginTop: '0.75rem' }}>
            <div className="map-sidebar-label">
              Year {yearSlider !== null && <span style={{ color: 'var(--gold)' }}>{yearSlider}</span>}
              {yearSlider !== null && (
                <button className="map-keyword-clear" onClick={() => setYearSlider(null)}>clear</button>
              )}
            </div>
            <input
              type="range"
              min={yearBounds[0]}
              max={yearBounds[1]}
              value={yearSlider ?? yearBounds[0]}
              onChange={e => setYearSlider(Number(e.target.value))}
              className="map-year-slider"
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.55rem', color: 'var(--text-muted)' }}>
              <span>{yearBounds[0]}</span>
              <span>{yearBounds[1]}</span>
            </div>
          </div>
        )}

        {/* Keyword filter */}
        <div className="map-sidebar-section" style={{ marginTop: '0.75rem' }}>
          <div className="map-sidebar-label">
            Keywords
            <span style={{ display: 'flex', gap: '0.4rem' }}>
              {hiddenTags.size > 0 && (
                <button className="map-keyword-clear" onClick={() => setHiddenTags(new Set())}>unhide ({hiddenTags.size})</button>
              )}
              {activeKeywords.size > 0 && (
                <button className="map-keyword-clear" onClick={() => setActiveKeywords(new Set())}>clear</button>
              )}
              <button className="map-keyword-clear" onClick={exportKeywords} title="Copy all keywords to clipboard">export</button>
            </span>
          </div>

          {activeKeywords.size > 1 && (
            <div className="map-keyword-mode">
              <button className={`map-keyword-mode-btn ${filterMode === 'any' ? 'active' : ''}`}
                onClick={() => setFilterMode('any')}>Any</button>
              <button className={`map-keyword-mode-btn ${filterMode === 'all' ? 'active' : ''}`}
                onClick={() => setFilterMode('all')}>All</button>
            </div>
          )}

          <input
            className="map-keyword-search"
            value={keywordSearch}
            onChange={e => setKeywordSearch(e.target.value)}
            placeholder="Search keywords..."
          />

          <div className="map-keyword-list">
            {visibleKeywords.map(([kw, count]) => {
              const isHidden = hiddenTags.has(kw);
              return (
                <button
                  key={kw}
                  className={`map-keyword ${activeKeywords.has(kw) ? 'active' : ''} ${isHidden ? 'hidden-tag' : ''}`}
                  onClick={() => toggleKeyword(kw)}
                  onContextMenu={(e) => { e.preventDefault(); toggleHideTag(kw); }}
                  title={isHidden ? `"${kw}" connections hidden — right-click to show` : `Right-click to hide "${kw}" connections`}
                >
                  {isHidden && <span style={{ marginRight: '0.15rem', fontSize: '0.5rem' }}>⊘</span>}
                  {kw} <span className="map-keyword-count">{count}</span>
                </button>
              );
            })}
          </div>

          {embed && !keywordSearch.trim() && filteredKeywords.length > EMBED_KEYWORDS_PREVIEW && (
            <button
              className="map-keyword-more"
              onClick={() => setShowAllKeywords(s => !s)}
            >
              {showAllKeywords
                ? 'show less'
                : `show all (${filteredKeywords.length})`}
            </button>
          )}
        </div>

        {!embed && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.55rem', color: 'var(--text-muted)', marginTop: '0.5rem', padding: '0 0.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Drag to pin · Dbl-click unpin</span>
            <button style={{ font: 'inherit', fontSize: '0.55rem', color: 'var(--gold-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
              onClick={() => {
                if (!graphRef.current) return;
                graph.nodes.forEach(n => { n.fx = undefined; n.fy = undefined; });
                graphRef.current.d3ReheatSimulation();
              }}>reset</button>
          </div>
        )}
      </div>
    </div>
  );
}
