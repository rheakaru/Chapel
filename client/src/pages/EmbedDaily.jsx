import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';

// Standalone embeddable daily visualization.
// Renders without nav/controls. Intended to be iframe'd into another site.
// Route: /embed/daily

const TYPE_COLORS = {
  artwork: '#c9a86c', book: '#7ab8d3', poem: '#b8d37a', article: '#d3b87a', song: '#a89fd3',
  movie: '#d3a87a', tv: '#7ad3b8', quote: '#d37a7a',
};
const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

const imgCache = {};

// Use the Cloud Function URL directly so first-of-day generation isn't killed
// by the 60s Firebase Hosting proxy timeout.
const DAILY_BASE = 'https://us-central1-chapel-59b48.cloudfunctions.net/api/api/visualizations/daily';

export default function EmbedDaily() {
  const containerRef = useRef(null);
  const graphRef = useRef(null);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState(null);
  const [ForceGraph, setForceGraph] = useState(null);
  const [dims, setDims] = useState({ w: 800, h: 600 });
  const [selectedNode, setSelectedNode] = useState(null);

  // Allow URL param ?light=1 and ?theme=light for host sites
  // Allow ?date=YYYY-MM-DD to view a specific day from the archive
  const params = new URLSearchParams(window.location.search);
  const lightMode = params.get('light') === '1' || params.get('theme') === 'light';
  const dateParam = params.get('date');

  useEffect(() => {
    const url = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? `${DAILY_BASE}/${dateParam}`
      : DAILY_BASE;
    fetch(url)
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setPayload)
      .catch(err => setError(err.message || 'Failed to load'));
  }, [dateParam]);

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
    if (!graphRef.current || !payload?.spec) return;
    const fg = graphRef.current;
    fg.d3Force('charge').strength(-200).distanceMax(400);
    fg.d3Force('link').distance(100);
    fg.d3ReheatSimulation();
  }, [ForceGraph, payload]);

  const graphData = useMemo(() => {
    const spec = payload?.spec;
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
  }, [payload]);

  const loadingImgs = useRef(0);
  const paintNode = useCallback((node, ctx, globalScale) => {
    const x = node.x, y = node.y;
    if (!isFinite(x) || !isFinite(y)) return;
    const isArtwork = node.type === 'artwork';
    const baseR = isArtwork ? (node.val + 8) : (node.val + 3);
    const color = node.color;
    const isSelected = selectedNode?.id === node.id;
    const outerR = baseR * (isSelected ? 2.2 : 1.6);
    ctx.fillStyle = lightMode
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
      ctx.fillStyle = lightMode ? (isSelected ? '#333' : '#555') : (isSelected ? '#fff' : '#fffbe8');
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
    ctx.fillStyle = lightMode
      ? (isSelected ? 'rgba(30,30,30,0.95)' : 'rgba(60,60,60,0.75)')
      : (isSelected ? 'rgba(226,221,213,0.95)' : 'rgba(226,221,213,0.7)');
    ctx.textAlign = 'center';
    ctx.fillText((node.label || '').slice(0, 30), x, y + outerR + fontSize + 2);
    if (node.author) {
      ctx.font = `${Math.max(6, 9 / globalScale)}px "DM Mono", monospace`;
      ctx.fillStyle = lightMode ? 'rgba(80,80,80,0.7)' : 'rgba(122,118,112,0.6)';
      ctx.fillText(node.author.slice(0, 25), x, y + outerR + fontSize + 16);
    }
  }, [lightMode, selectedNode]);

  const handleNodeClick = useCallback((node) => setSelectedNode(node), []);
  const handleBackgroundClick = useCallback(() => setSelectedNode(null), []);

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
      const mx = (sx + tx) / 2 + nx * 8;
      const my = (sy + ty) / 2 + ny * 8;
      const fontSize = Math.max(6, 8 / globalScale);
      ctx.font = `${fontSize}px "DM Mono", monospace`;
      ctx.fillStyle = lightMode ? 'rgba(100,80,30,0.75)' : 'rgba(201,168,108,0.65)';
      ctx.textAlign = 'center';
      ctx.fillText(link.label, mx, my);
    }
  }, [lightMode]);

  const bg = lightMode ? '#f5f2ed' : '#0a0a0a';
  const fg = lightMode ? '#3a2e18' : '#e2ddd5';
  const dim = lightMode ? '#6b5a3a' : 'rgba(226,221,213,0.6)';

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        background: bg,
        color: fg,
        fontFamily: 'EB Garamond, Georgia, serif',
        overflow: 'hidden',
      }}
    >
      {payload?.spec && (
        <div style={{
          position: 'absolute',
          top: 16, left: 16, right: 16,
          zIndex: 2,
          pointerEvents: 'none',
        }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.15em', color: dim }}>
            {dateParam ? payload.date : 'today'} · {payload.word}
          </div>
          <div style={{ fontSize: '1.3rem', fontStyle: 'italic', marginTop: 4 }}>
            {payload.spec.title}
          </div>
          {payload.spec.subtitle && (
            <div style={{ fontSize: '0.85rem', color: dim, marginTop: 2 }}>
              {payload.spec.subtitle}
            </div>
          )}
        </div>
      )}

      {ForceGraph && graphData.nodes.length > 0 && (
        <ForceGraph
          ref={graphRef}
          graphData={graphData}
          width={dims.w}
          height={dims.h}
          backgroundColor={bg}
          nodeCanvasObject={paintNode}
          nodeCanvasObjectMode={() => 'replace'}
          linkCanvasObject={paintLink}
          linkCanvasObjectMode={() => 'replace'}
          onNodeClick={handleNodeClick}
          onBackgroundClick={handleBackgroundClick}
          enableNodeDrag={false}
          enableZoomInteraction={true}
          enablePanInteraction={true}
          nodeLabel={node => `${node.label}${node.author ? ' · ' + node.author : ''}`}
          d3AlphaDecay={0.025}
          d3VelocityDecay={0.3}
          cooldownTicks={120}
        />
      )}

      {selectedNode && (
        <div
          className="map-preview-panel"
          style={lightMode ? {
            background: 'rgba(245,242,237,0.96)',
            borderColor: 'rgba(140,110,50,0.35)',
            color: '#3a2e18',
          } : undefined}
        >
          <button
            className="map-preview-close"
            onClick={() => setSelectedNode(null)}
            style={lightMode ? { color: '#6b5a3a' } : undefined}
          >×</button>
          <div className="map-preview-content">
            {selectedNode.coverUrl && (
              <img src={selectedNode.coverUrl} alt="" className="map-preview-cover" />
            )}
            <div className="map-preview-info">
              <div className="map-preview-type" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                {TYPE_ICONS[selectedNode.type]} {selectedNode.type}
              </div>
              <div className="map-preview-title" style={lightMode ? { color: '#3a2e18' } : undefined}>
                {selectedNode.label}
              </div>
              {selectedNode.author && (
                <div className="map-preview-sub" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                  {selectedNode.author}
                </div>
              )}
              {selectedNode.year && (
                <div className="map-preview-sub" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                  {selectedNode.year}
                </div>
              )}
              {selectedNode.reason && (
                <div style={{
                  fontFamily: 'EB Garamond, Georgia, serif',
                  fontSize: '0.8rem',
                  fontStyle: 'italic',
                  color: lightMode ? '#8a6b2a' : 'rgba(201,168,108,0.75)',
                  marginTop: '0.3rem',
                  lineHeight: 1.4,
                }}>
                  {selectedNode.reason}
                </div>
              )}
              {selectedNode.tags?.length > 0 && (
                <div className="map-preview-tags">
                  {selectedNode.tags.slice(0, 5).map(t => (
                    <span key={t} className="tag">{t}</span>
                  ))}
                </div>
              )}
              <a
                href={`/node/${selectedNode.id}`}
                target="_top"
                rel="noopener"
                className="map-preview-link"
              >Open →</a>
            </div>
          </div>
        </div>
      )}

      {!payload && !error && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: dim, fontStyle: 'italic',
        }}>
          drawing today's constellation…
        </div>
      )}

      {error && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#e05555',
        }}>
          {error}
        </div>
      )}
    </div>
  );
}
