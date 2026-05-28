import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getNodes, findYearsForNodes } from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

// Layout config
const AXIS_WIDTH = 96;          // left axis column width
const CARD_W = 96;              // work card width
const CARD_H = 132;              // work card height (cover + title)
const COL_GAP = 12;
const ROW_GAP = 14;
const BAND_PAD_Y = 18;          // padding inside an active year band
const MIN_BAND_H = 80;          // minimum height of an active year band
const GAP_BAND_H = 14;          // height of a collapsed empty range

function parseYear(v) {
  if (v == null) return null;
  // Year may be "1923", "c. 1923", "1923–24", etc. Pull the first 3-4 digit number.
  const m = String(v).match(/-?\d{3,4}/);
  if (!m) return null;
  const n = parseInt(m[0], 10);
  if (isNaN(n)) return null;
  return n;
}

// ─── Work card ────────────────────────────────────────────────────────────

function WorkCard({ node, onClick }) {
  const cover = node.imageUrl || node.coverUrl;
  return (
    <button
      onClick={() => onClick(node)}
      style={{
        width: CARD_W,
        height: CARD_H,
        background: 'transparent',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
      }}
      title={`${node.title}${node.author ? ' · ' + node.author : ''}`}
    >
      <div style={{
        width: 76,
        height: 76,
        background: cover
          ? `center/cover no-repeat url("${cover}")`
          : 'rgba(201,168,108,0.08)',
        border: '1px solid var(--border)',
        borderRadius: 2,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: '0.95rem',
        flexShrink: 0,
        transition: 'border-color 0.15s ease, transform 0.15s ease',
      }}
      className="span-card-img"
      >
        {!cover && (TYPE_ICONS[node.type] || '·')}
      </div>
      <div style={{
        fontFamily: 'EB Garamond, Georgia, serif',
        fontStyle: 'italic',
        fontSize: '0.78rem',
        lineHeight: 1.2,
        color: 'var(--text)',
        wordBreak: 'break-word',
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
        maxWidth: CARD_W,
      }}>
        {node.title}
      </div>
      {(node.author || node.artist || node.director || node.creator) && (
        <div style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.6rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.04em',
          maxWidth: CARD_W,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {node.author || node.artist || node.director || node.creator}
        </div>
      )}
    </button>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────

export default function Span() {
  const { canWrite } = useAuth();
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [colsCount, setColsCount] = useState(6);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillProgress, setBackfillProgress] = useState(null); // { done, total, found }

  useEffect(() => {
    getNodes({ limit: 2000, slim: 1 })
      .then(({ nodes: n }) => setNodes(n || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Responsive column count based on viewport
  useEffect(() => {
    function recompute() {
      const w = window.innerWidth;
      const available = w - AXIS_WIDTH - 80; // padding
      const cols = Math.max(2, Math.floor(available / (CARD_W + COL_GAP)));
      setColsCount(Math.min(cols, 8));
    }
    recompute();
    window.addEventListener('resize', recompute);
    return () => window.removeEventListener('resize', recompute);
  }, []);

  // Group nodes by year, build segments (active bands + gap bands)
  const { segments, undated, totalDated, minYear, maxYear } = useMemo(() => {
    const byYear = new Map();
    const undated = [];
    for (const n of nodes) {
      const y = parseYear(n.year);
      if (y == null) {
        undated.push(n);
        continue;
      }
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(n);
    }
    const years = [...byYear.keys()].sort((a, b) => a - b);
    if (years.length === 0) {
      return { segments: [], undated, totalDated: 0, minYear: null, maxYear: null };
    }
    const minYear = years[0];
    const maxYear = years[years.length - 1];
    const segs = [];
    let prev = null;
    for (const y of years) {
      if (prev != null && y > prev + 1) {
        // collapse the empty range into one gap segment
        segs.push({ type: 'gap', from: prev + 1, to: y - 1 });
      }
      const works = byYear.get(y);
      segs.push({ type: 'band', year: y, works });
      prev = y;
    }
    let totalDated = 0;
    for (const v of byYear.values()) totalDated += v.length;
    return { segments: segs, undated, totalDated, minYear, maxYear };
  }, [nodes]);

  async function handleBackfillYears() {
    if (backfilling) return;
    // Snapshot which nodes need years right now
    const targets = nodes.filter(n => parseYear(n.year) == null);
    if (targets.length === 0) return;
    setBackfilling(true);
    setBackfillProgress({ done: 0, total: targets.length, found: 0 });
    const BATCH = 20;
    let foundTotal = 0;
    for (let i = 0; i < targets.length; i += BATCH) {
      const slice = targets.slice(i, i + BATCH);
      try {
        const res = await findYearsForNodes(slice.map(n => n.id));
        const yearMap = {};
        for (const u of (res.updated || [])) yearMap[u.id] = u.year;
        // Patch local state in one pass
        setNodes(prev => prev.map(n => yearMap[n.id] ? { ...n, year: yearMap[n.id] } : n));
        foundTotal += (res.updated || []).length;
      } catch (e) {
        // keep going on partial failure
      }
      setBackfillProgress({ done: Math.min(i + BATCH, targets.length), total: targets.length, found: foundTotal });
    }
    setBackfilling(false);
  }

  function bandHeight(works) {
    const rows = Math.ceil(works.length / colsCount);
    return Math.max(MIN_BAND_H, rows * CARD_H + (rows - 1) * ROW_GAP + BAND_PAD_Y * 2);
  }

  return (
    <div className="page" style={{ paddingBottom: '4rem' }}>
      <style>{`
        .span-card-img:hover { border-color: var(--gold) !important; transform: translateY(-2px); }
      `}</style>

      <div className="page-header">
        <h1 className="page-title">Span</h1>
        <p className="page-subtitle">
          {loading ? 'loading…' : (
            <>
              {totalDated} dated work{totalDated !== 1 ? 's' : ''}{minYear != null && (
                <> · {minYear}–{maxYear}</>
              )}
              {undated.length > 0 && <> · {undated.length} undated</>}
            </>
          )}
        </p>
      </div>

      {!loading && segments.length === 0 && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', textAlign: 'center', padding: '4rem 1rem' }}>
          No works with years yet. Add a year to a work to see it on the timeline.
        </div>
      )}

      {!loading && segments.length > 0 && (
        <div style={{
          position: 'relative',
          paddingLeft: AXIS_WIDTH,
          paddingRight: 24,
          marginTop: '1.5rem',
        }}>
          {/* Continuous vertical axis line */}
          <div style={{
            position: 'absolute',
            top: 0, bottom: 0,
            left: AXIS_WIDTH - 1,
            width: 1,
            background: 'rgba(201,168,108,0.25)',
          }} />

          {segments.map((seg, idx) => {
            if (seg.type === 'gap') {
              const span = seg.to - seg.from + 1;
              return (
                <div
                  key={`gap-${idx}`}
                  style={{
                    position: 'relative',
                    height: GAP_BAND_H,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <div style={{
                    position: 'absolute',
                    left: -AXIS_WIDTH,
                    width: AXIS_WIDTH - 12,
                    textAlign: 'right',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.6rem',
                    color: 'var(--text-dim)',
                    fontStyle: 'italic',
                    letterSpacing: '0.04em',
                  }}>
                    {span === 1 ? `${seg.from}` : `${seg.from}–${seg.to}`}
                  </div>
                  {/* faint dotted segment to indicate empty stretch */}
                  <div style={{
                    flex: 1,
                    height: 1,
                    borderTop: '1px dashed rgba(201,168,108,0.18)',
                    marginLeft: -1,
                  }} />
                </div>
              );
            }

            const h = bandHeight(seg.works);
            return (
              <div
                key={`band-${seg.year}`}
                style={{
                  position: 'relative',
                  minHeight: h,
                  paddingTop: BAND_PAD_Y,
                  paddingBottom: BAND_PAD_Y,
                  paddingLeft: 24,
                }}
              >
                {/* Year label — left axis */}
                <div style={{
                  position: 'absolute',
                  top: BAND_PAD_Y,
                  left: -AXIS_WIDTH,
                  width: AXIS_WIDTH - 12,
                  textAlign: 'right',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.85rem',
                  color: 'var(--gold)',
                  letterSpacing: '0.06em',
                  fontWeight: 500,
                }}>
                  {seg.year}
                </div>
                {/* Tick mark on axis */}
                <div style={{
                  position: 'absolute',
                  top: BAND_PAD_Y + 7,
                  left: -2,
                  width: 8,
                  height: 1,
                  background: 'var(--gold)',
                }} />

                {/* Works grid */}
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: `${ROW_GAP}px ${COL_GAP}px`,
                  alignItems: 'flex-start',
                }}>
                  {seg.works.map(node => (
                    <WorkCard key={node.id} node={node} onClick={setSelected} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Undated section */}
      {!loading && undated.length > 0 && (
        <div style={{ marginTop: '3rem', paddingLeft: AXIS_WIDTH + 24, paddingRight: 24 }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '0.75rem',
            gap: '1rem',
            flexWrap: 'wrap',
          }}>
            <div style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.65rem',
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: 'var(--text-muted)',
            }}>
              Undated · {undated.length}
            </div>
            {canWrite && (
              <button
                className="btn btn-ghost"
                onClick={handleBackfillYears}
                disabled={backfilling}
                style={{ fontSize: '0.75rem', color: 'var(--gold)' }}
                title="Ask Claude to find publication / creation years for these works"
              >
                {backfilling
                  ? `Finding years… ${backfillProgress?.done || 0}/${backfillProgress?.total || 0}${backfillProgress?.found ? ` · ${backfillProgress.found} found` : ''}`
                  : `↓ Find years for these (${undated.length})`
                }
              </button>
            )}
          </div>
          {!backfilling && backfillProgress && backfillProgress.done > 0 && (
            <div style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.7rem',
              color: 'var(--gold-dim)',
              fontStyle: 'italic',
              marginBottom: '0.75rem',
            }}>
              ✓ Filled {backfillProgress.found} of {backfillProgress.total}. Claude returned null for the rest — you can edit them manually on the node page.
            </div>
          )}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: `${ROW_GAP}px ${COL_GAP}px`,
            alignItems: 'flex-start',
          }}>
            {undated.map(node => (
              <WorkCard key={node.id} node={node} onClick={setSelected} />
            ))}
          </div>
        </div>
      )}

      {/* Preview panel */}
      {selected && (
        <div className="map-preview-panel">
          <button className="map-preview-close" onClick={() => setSelected(null)}>×</button>
          <div className="map-preview-content">
            {(selected.imageUrl || selected.coverUrl) && (
              <img src={selected.imageUrl || selected.coverUrl} alt="" className="map-preview-cover" />
            )}
            <div className="map-preview-info">
              <div className="map-preview-type">{TYPE_ICONS[selected.type]} {selected.type}</div>
              <div className="map-preview-title">{selected.title}</div>
              {(selected.author || selected.artist || selected.director || selected.creator) && (
                <div className="map-preview-sub">
                  {selected.author || selected.artist || selected.director || selected.creator}
                </div>
              )}
              {selected.year && <div className="map-preview-sub">{selected.year}</div>}
              <Link to={`/node/${selected.id}`} className="map-preview-link">Open →</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
