import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getPublicEssay } from '../api.js';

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

export default function EssayViewSimple() {
  const { essayId } = useParams();
  const [essay, setEssay] = useState(null);
  const [nodes, setNodes] = useState({});
  const [tags, setTags] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lm, setLm] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    setLoading(true);
    getPublicEssay(essayId)
      .then(({ essay: e, nodes: n, tags: t }) => { setEssay(e); setNodes(n || {}); setTags(t || {}); })
      .catch(err => setError(err.message || 'Not found'))
      .finally(() => setLoading(false));
  }, [essayId]);

  if (loading) return <div style={{ textAlign: 'center', padding: '4rem', fontFamily: '"EB Garamond", serif', color: '#777' }}>Loading...</div>;
  if (error) return <div style={{ textAlign: 'center', padding: '4rem', color: '#e05555', fontFamily: '"EB Garamond", serif' }}>{error}</div>;
  if (!essay) return null;

  const segments = parseContent(essay.content);
  const nodeIds = [...new Set(segments.filter(s => s.type === 'node').map(s => s.id))];
  const tagIds = [...new Set(segments.filter(s => s.type === 'tag').map(s => s.id.replace(/^tag:/, '')))];

  // Colors
  const bg = lm ? '#faf8f5' : '#0d0d0d';
  const tc = lm ? '#2a2a2a' : '#e2ddd5';
  const dim = lm ? '#888' : '#7a7670';
  const muted = lm ? '#bbb' : '#333';
  const nc = lm ? '#6b5020' : '#c9a86c';
  const tgc = lm ? '#4a7040' : '#b8d37a';
  const surface = lm ? '#f0ede6' : '#161616';
  const border = lm ? '#ddd5c8' : '#2a2a2a';

  return (
    <div style={{ minHeight: '100vh', background: bg, color: tc, fontFamily: '"EB Garamond", Georgia, serif' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '0.5rem 1.5rem',
        position: 'sticky', top: 0, zIndex: 10, background: lm ? 'rgba(250,248,245,0.92)' : 'rgba(13,13,13,0.92)',
      }}>
        <a href={`/read/${essayId}`} style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.7rem', color: dim, textDecoration: 'none', padding: '0.3rem 0.7rem', border: `1px solid ${border}`, borderRadius: 4 }}>
          Canvas view
        </a>
        <button onClick={() => setLm(!lm)} style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.75rem', color: dim, background: 'none', border: `1px solid ${border}`, borderRadius: 4, padding: '0.3rem 0.7rem', cursor: 'pointer' }}>
          {lm ? '◗ Dark' : '◑ Light'}
        </button>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '2rem 1.5rem 4rem' }}>
        {/* Title */}
        <h1 style={{ fontSize: '2.2rem', fontWeight: 400, lineHeight: 1.25, marginBottom: '0.4rem' }}>{essay.title}</h1>
        {essay.summary && (
          <p style={{ fontSize: '1.05rem', fontStyle: 'italic', color: dim, marginBottom: '2rem', lineHeight: 1.5 }}>{essay.summary}</p>
        )}

        {/* 2/3 + 1/3 layout */}
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '2.5rem', alignItems: 'start' }}>
          {/* Essay text (2/3) */}
          <div style={{ fontSize: '1.12rem', lineHeight: 1.95, letterSpacing: '0.01em' }}>
            {segments.map((seg, i) => {
              if (seg.type === 'text') {
                return seg.text.split('\n\n').map((para, j) => (
                  <React.Fragment key={`${i}-${j}`}>
                    {j > 0 && <div style={{ height: '0.6em' }} />}
                    {para.split('\n').map((line, k) => (
                      <React.Fragment key={`${i}-${j}-${k}`}>
                        {k > 0 && <br />}
                        {line}
                      </React.Fragment>
                    ))}
                  </React.Fragment>
                ));
              }

              const isNode = seg.type === 'node';
              return (
                <span
                  key={i}
                  onClick={() => setExpandedId(expandedId === seg.id ? null : seg.id)}
                  style={{
                    color: isNode ? nc : tgc,
                    fontWeight: 600,
                    cursor: 'pointer',
                    borderBottom: `1.5px solid ${(isNode ? nc : tgc) + '44'}`,
                    paddingBottom: 1,
                  }}
                >
                  {seg.display}
                </span>
              );
            })}
          </div>

          {/* Right sidebar (1/3) — works + tags, click to expand */}
          <div style={{ position: 'sticky', top: 60, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
            {/* Tagged works */}
            {nodeIds.length > 0 && (
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: muted, marginBottom: '0.5rem' }}>
                  Works in this essay
                </div>
                {nodeIds.map(nid => {
                  const node = nodes[nid];
                  if (!node) return null;
                  const isExpanded = expandedId === nid;
                  return (
                    <div key={nid} style={{ marginBottom: '0.5rem' }}>
                      <div
                        onClick={() => setExpandedId(isExpanded ? null : nid)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer',
                          padding: '0.4rem 0.5rem', borderRadius: 6,
                          background: isExpanded ? surface : 'transparent',
                          border: `1px solid ${isExpanded ? border : 'transparent'}`,
                          transition: 'background 0.12s',
                        }}
                      >
                        {node.coverUrl ? (
                          <img src={node.coverUrl} alt="" style={{ width: 32, height: 44, objectFit: 'cover', borderRadius: 3, flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: 32, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: surface, borderRadius: 3, flexShrink: 0, fontSize: '0.9rem', color: muted }}>{TYPE_ICONS[node.type]}</div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 500, lineHeight: 1.25, color: tc }}>{node.title}</div>
                          {node.author && <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.6rem', color: dim }}>{node.author}</div>}
                        </div>
                      </div>

                      {/* Expanded details */}
                      {isExpanded && (
                        <div style={{ padding: '0.6rem 0.5rem', background: surface, border: `1px solid ${border}`, borderTop: 'none', borderRadius: '0 0 6px 6px', marginTop: -1 }}>
                          {node.coverUrl && <img src={node.coverUrl} alt="" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 4, marginBottom: '0.5rem' }} />}
                          <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.5rem', color: muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{TYPE_ICONS[node.type]} {node.type}</div>
                          <div style={{ fontSize: '0.95rem', marginBottom: '0.15rem' }}>{node.title}</div>
                          {node.author && <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.68rem', color: dim }}>{node.author}</div>}
                          {node.year && <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.65rem', color: muted }}>{node.year}</div>}
                          {node.summary && <div style={{ fontSize: '0.82rem', fontStyle: 'italic', color: dim, marginTop: '0.4rem', lineHeight: 1.45 }}>{node.summary.slice(0, 200)}</div>}
                          {(node.quotes || []).length > 0 && (
                            <div style={{ marginTop: '0.5rem' }}>
                              {node.quotes.slice(0, 2).map((q, qi) => (
                                <blockquote key={qi} style={{ fontSize: '0.78rem', fontStyle: 'italic', color: dim, borderLeft: `2px solid ${nc}`, paddingLeft: '0.5rem', margin: '0.3rem 0', lineHeight: 1.4 }}>{q.slice(0, 120)}</blockquote>
                              ))}
                            </div>
                          )}
                          {(node.tags || []).length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.2rem', marginTop: '0.4rem' }}>
                              {node.tags.slice(0, 6).map(t => (
                                <span key={t} style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.48rem', padding: '0.08rem 0.25rem', borderRadius: 100, border: `1px solid ${border}`, color: muted }}>{t}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Referenced tags/ideas */}
            {tagIds.length > 0 && (
              <div>
                <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: muted, marginBottom: '0.5rem' }}>
                  Ideas referenced
                </div>
                {tagIds.map(tag => {
                  const isExpanded = expandedId === `tag:${tag}`;
                  const tagNodes = tags[tag] || [];
                  return (
                    <div key={tag} style={{ marginBottom: '0.4rem' }}>
                      <div
                        onClick={() => setExpandedId(isExpanded ? null : `tag:${tag}`)}
                        style={{
                          cursor: 'pointer', padding: '0.3rem 0.5rem', borderRadius: 6,
                          background: isExpanded ? surface : 'transparent',
                          border: `1px solid ${isExpanded ? border : 'transparent'}`,
                          fontStyle: 'italic', fontSize: '0.85rem', color: tgc,
                        }}
                      >
                        {tag}
                      </div>
                      {isExpanded && tagNodes.length > 0 && (
                        <div style={{ padding: '0.4rem 0.5rem', background: surface, border: `1px solid ${border}`, borderTop: 'none', borderRadius: '0 0 6px 6px', marginTop: -1 }}>
                          <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.55rem', color: muted, marginBottom: '0.3rem' }}>{tagNodes.length} related work{tagNodes.length !== 1 ? 's' : ''}</div>
                          {tagNodes.map(n => (
                            <div key={n.id} style={{ fontSize: '0.78rem', margin: '0.15rem 0', color: tc }}>
                              {TYPE_ICONS[n.type]} {n.title}
                              {n.author && <span style={{ color: dim, fontSize: '0.68rem' }}> · {n.author}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{ textAlign: 'center', padding: '2rem', fontFamily: '"DM Mono", monospace', fontSize: '0.65rem', color: muted, letterSpacing: '0.1em' }}>
        Written in Chapel
      </div>
    </div>
  );
}
