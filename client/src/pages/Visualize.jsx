import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { generateVisualization, getSavedVisualizations, saveVisualization, deleteSavedVisualization } from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_COLORS = {
  artwork: '#c9a86c', book: '#7ab8d3', poem: '#b8d37a', article: '#d3b87a', song: '#a89fd3',
  movie: '#d3a87a', tv: '#7ad3b8', quote: '#d37a7a',
};
const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

const imgCache = {};

export default function Visualize() {
  const { canWrite } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const graphRef = useRef(null);
  const [prompt, setPrompt] = useState('');
  const [spec, setSpec] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ForceGraph, setForceGraph] = useState(null);
  const [dims, setDims] = useState({ w: 800, h: 600 });
  const [selectedNode, setSelectedNode] = useState(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [saved, setSaved] = useState([]);
  const [saving, setSaving] = useState(false);
  const [lightMode, setLightMode] = useState(false);

  // Load saved visualizations from Firestore
  useEffect(() => {
    getSavedVisualizations().then(({ items }) => setSaved(items || [])).catch(() => {});
  }, []);

  useEffect(() => {
    import('react-force-graph-2d').then(m => setForceGraph(() => m.default));
  }, []);

  useEffect(() => {
    function measure() {
      if (containerRef.current) {
        setDims({ w: containerRef.current.offsetWidth, h: containerRef.current.offsetHeight });
      }
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    if (!graphRef.current || !spec) return;
    const fg = graphRef.current;
    fg.d3Force('charge').strength(-200).distanceMax(400);
    fg.d3Force('link').distance(100);
    fg.d3ReheatSimulation();
  }, [ForceGraph, spec]);

  // ─── Generate ──────────────────────────────────────────────────────────

  async function handleGenerate(e) {
    e?.preventDefault();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    setSpec(null);
    setSelectedNode(null);
    try {
      const { spec: s } = await generateVisualization(prompt.trim());
      setSpec(s);
    } catch (err) {
      setError(err.message || 'Failed to generate visualization');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!spec || saving) return;
    setSaving(true);
    try {
      await saveVisualization(prompt.trim(), spec);
      // Refresh the list
      const { items } = await getSavedVisualizations();
      setSaved(items || []);
    } catch (_) {}
    setSaving(false);
  }

  function loadSaved(entry) {
    setPrompt(entry.prompt);
    setSpec(entry.spec);
    setSelectedNode(null);
    setShowLibrary(false);
  }

  async function handleDeleteSaved(id) {
    try {
      await deleteSavedVisualization(id);
      setSaved(prev => prev.filter(s => s.id !== id));
    } catch (_) {}
  }

  // ─── Build graph data ─────────────────────────────────────────────────

  const graphData = useMemo(() => {
    if (!spec?.nodes) return { nodes: [], links: [] };
    const nodes = spec.nodes.map(n => ({
      id: n.id,
      label: n.title,
      type: n.type,
      color: TYPE_COLORS[n.type] || '#888',
      val: 4,
      author: n.author,
      year: n.year,
      coverUrl: n.imageUrl || n.coverUrl || null,
      reason: n.reason,
      tags: n.tags || [],
    }));
    const nodeIds = new Set(nodes.map(n => n.id));
    const links = (spec.connections || [])
      .filter(c => nodeIds.has(c.from) && nodeIds.has(c.to))
      .map(c => ({ source: c.from, target: c.to, label: c.label }));
    return { nodes, links };
  }, [spec]);

  // ─── Paint node ────────────────────────────────────────────────────────

  const loadingImgs = useRef(0);

  const paintNode = useCallback((node, ctx, globalScale) => {
    const x = node.x, y = node.y;
    if (!isFinite(x) || !isFinite(y)) return;

    const isArtwork = node.type === 'artwork';
    const baseR = isArtwork ? (node.val + 8) : (node.val + 3);
    const color = node.color;
    const isSelected = selectedNode?.id === node.id;
    const lm = lightMode;

    const outerR = baseR * (isSelected ? 2.2 : 1.6);
    ctx.fillStyle = lm
      ? (color + (isSelected ? '33' : '18'))
      : (color + (isSelected ? '44' : '22'));
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, Math.PI * 2);
    ctx.fill();

    if (isArtwork && node.coverUrl) {
      const imgR = baseR * 1.0;
      const cached = imgCache[node.coverUrl];
      const img = cached === 'error' ? null : (cached?.complete && cached?.naturalWidth > 0 ? cached : null);
      if (!img && !cached && loadingImgs.current < 6) {
        loadingImgs.current++;
        const newImg = new Image();
        newImg.onload = () => { imgCache[node.coverUrl] = newImg; loadingImgs.current--; };
        newImg.onerror = () => { imgCache[node.coverUrl] = 'error'; loadingImgs.current--; };
        newImg.src = node.coverUrl;
        imgCache[node.coverUrl] = newImg;
      }
      if (img) {
        try {
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, imgR, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, x - imgR, y - imgR, imgR * 2, imgR * 2);
          ctx.restore();
        } catch (_) { ctx.restore(); }
        ctx.strokeStyle = color + '66';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(x, y, imgR, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = color + '88';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(2, baseR * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = lm ? (isSelected ? '#333' : '#555') : (isSelected ? '#fff' : '#fffbe8');
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, baseR * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }

    if (isSelected) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, outerR + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    const fontSize = isSelected ? Math.max(9, 13 / globalScale) : Math.max(7, 11 / globalScale);
    ctx.font = `italic ${fontSize}px EB Garamond, serif`;
    ctx.fillStyle = lm
      ? (isSelected ? 'rgba(30,30,30,0.95)' : 'rgba(60,60,60,0.75)')
      : (isSelected ? 'rgba(226,221,213,0.95)' : 'rgba(226,221,213,0.7)');
    ctx.textAlign = 'center';
    ctx.fillText(node.label.slice(0, 30), x, y + outerR + fontSize + 2);

    if (node.author) {
      ctx.font = `${Math.max(6, 9 / globalScale)}px "DM Mono", monospace`;
      ctx.fillStyle = lm ? 'rgba(80,80,80,0.7)' : 'rgba(122,118,112,0.6)';
      ctx.fillText(node.author.slice(0, 25), x, y + outerR + fontSize + 16);
    }
  }, [selectedNode, lightMode]);

  // ─── Paint link ────────────────────────────────────────────────────────

  const paintLink = useCallback((link, ctx, globalScale) => {
    const sx = link.source?.x, sy = link.source?.y;
    const tx = link.target?.x, ty = link.target?.y;
    if (!isFinite(sx) || !isFinite(sy) || !isFinite(tx) || !isFinite(ty)) return;

    ctx.strokeStyle = lightMode ? 'rgba(140,110,50,0.5)' : 'rgba(201,168,108,0.4)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    if (link.label && globalScale > 0.6) {
      const dx = tx - sx, dy = ty - sy;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) return;
      const nx = -dy / len, ny = dx / len;
      const offset = 8;
      const mx = (sx + tx) / 2 + nx * offset;
      const my = (sy + ty) / 2 + ny * offset;

      const fontSize = Math.max(6, 8 / globalScale);
      ctx.font = `${fontSize}px "DM Mono", monospace`;
      ctx.fillStyle = lightMode ? 'rgba(100,80,30,0.75)' : 'rgba(201,168,108,0.65)';
      ctx.textAlign = 'center';
      ctx.fillText(link.label, mx, my);
    }
  }, [lightMode]);

  // ─── Handlers ─────────────────────────────────────────────────────────

  const handleNodeClick = useCallback((node) => setSelectedNode(node), []);
  const handleNodeDragEnd = useCallback((node) => { node.fx = node.x; node.fy = node.y; }, []);
  const handleBackgroundClick = useCallback(() => setSelectedNode(null), []);

  return (
    <div className="viz-page">
      <form className="viz-prompt-bar" onSubmit={handleGenerate}>
        <div style={{ flex: 1 }}>
          <input
            className="viz-prompt-input"
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder={canWrite ? "Enter a theme, quote, or question..." : "Sign in to generate new visualizations"}
            disabled={loading || !canWrite}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading || !prompt.trim() || !canWrite}>
          {loading ? 'Thinking...' : 'Visualize'}
        </button>
        {spec && canWrite && (
          <>
            <button type="button" className="btn btn-ghost" onClick={handleSave} disabled={saving} style={{ fontSize: '0.8rem' }}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </>
        )}
        {spec && (
          <button type="button" className="btn btn-ghost" onClick={() => setLightMode(!lightMode)} style={{ fontSize: '0.8rem' }}>
            {lightMode ? '◗ Dark' : '◑ Light'}
          </button>
        )}
      </form>

      <div className="viz-canvas-wrap" ref={containerRef}>
        {/* Title overlay */}
        {spec && (
          <div className="viz-title-overlay">
            <div className="viz-title-main" style={lightMode ? { color: '#8a6b2a' } : undefined}>{spec.title}</div>
            {spec.subtitle && <div className="viz-title-sub" style={lightMode ? { color: '#6b5a3a' } : undefined}>{spec.subtitle}</div>}
          </div>
        )}

        {/* Force graph */}
        {ForceGraph && graphData.nodes.length > 0 && (
          <ForceGraph
            ref={graphRef}
            graphData={graphData}
            width={dims.w}
            height={dims.h}
            backgroundColor={lightMode ? '#f5f2ed' : '#0a0a0a'}
            nodeCanvasObject={paintNode}
            nodeCanvasObjectMode={() => 'replace'}
            linkCanvasObject={paintLink}
            linkCanvasObjectMode={() => 'replace'}
            onNodeClick={handleNodeClick}
            onNodeDragEnd={handleNodeDragEnd}
            onBackgroundClick={handleBackgroundClick}
            enableNodeDrag={true}
            nodeLabel={node => `${node.label}${node.author ? ' · ' + node.author : ''}`}
            d3AlphaDecay={0.025}
            d3VelocityDecay={0.3}
            cooldownTicks={120}
          />
        )}

        {/* Loading */}
        {loading && (
          <div className="viz-loading">
            <div style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Thinking...</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Claude is reading your library and selecting relevant works</div>
          </div>
        )}

        {/* Empty state */}
        {!loading && !spec && !error && (
          <div className="viz-empty">
            <div style={{ fontSize: '1.3rem', fontStyle: 'italic', color: 'var(--text-dim)', marginBottom: '0.5rem' }}>
              What do you want to see?
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: 400, lineHeight: 1.6 }}>
              Enter a theme, quote, question, or concept. Claude will find the works in your library that connect to it.
            </div>
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div className="viz-empty">
            <div style={{ color: '#e05555', marginBottom: '0.5rem' }}>{error}</div>
            <button className="btn btn-ghost" onClick={() => setError(null)}>Try again</button>
          </div>
        )}

        {/* Node preview panel */}
        {selectedNode && (
          <div className="map-preview-panel">
            <button className="map-preview-close" onClick={() => setSelectedNode(null)}>×</button>
            <div className="map-preview-content">
              {selectedNode.coverUrl && (
                <img src={selectedNode.coverUrl} alt="" className="map-preview-cover" />
              )}
              <div className="map-preview-info">
                <div className="map-preview-type">{TYPE_ICONS[selectedNode.type]} {selectedNode.type}</div>
                <div className="map-preview-title">{selectedNode.label}</div>
                {selectedNode.author && <div className="map-preview-sub">{selectedNode.author}</div>}
                {selectedNode.year && <div className="map-preview-sub">{selectedNode.year}</div>}
                {selectedNode.reason && (
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.8rem', fontStyle: 'italic', color: 'var(--gold-dim)', marginTop: '0.3rem' }}>
                    {selectedNode.reason}
                  </div>
                )}
                {selectedNode.tags?.length > 0 && (
                  <div className="map-preview-tags">
                    {selectedNode.tags.slice(0, 5).map(t => <span key={t} className="tag">{t}</span>)}
                  </div>
                )}
                <Link to={`/node/${selectedNode.id}`} className="map-preview-link">Open →</Link>
              </div>
            </div>
          </div>
        )}

        {/* Saved library toggle */}
        {saved.length > 0 && (
          <button
            className="viz-library-toggle"
            onClick={() => setShowLibrary(!showLibrary)}
          >
            {showLibrary ? '×' : `${saved.length} saved`}
          </button>
        )}

        {/* Saved library panel */}
        {showLibrary && (
          <div className="viz-library-panel">
            <div className="viz-library-title">Saved visualizations</div>
            {saved.map((entry) => (
              <div key={entry.id} className="viz-library-item">
                <button className="viz-library-item-btn" onClick={() => loadSaved(entry)}>
                  <div className="viz-library-item-prompt">{entry.spec?.title || entry.prompt}</div>
                  <div className="viz-library-item-date">
                    {entry.spec?.nodes?.length || 0} nodes
                  </div>
                </button>
                <button className="viz-library-item-del" onClick={() => handleDeleteSaved(entry.id)}>×</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
