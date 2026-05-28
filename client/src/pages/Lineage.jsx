import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getNodes,
  getLineage,
  generateLineageForNode,
  clearLineage,
} from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

// ─── Card ─────────────────────────────────────────────────────────────────

function LineageCard({ item, onOpenInLibrary }) {
  const inLib = item.inLibrary;
  const cover = item.imageUrl || item.coverUrl;
  const creator = item.creator || item.author;
  const wikiUrl = `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(`${item.title}${creator ? ' ' + creator : ''}`)}`;

  const cardStyle = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    width: 150,
    padding: '0.55rem 0.5rem',
    borderRadius: 4,
    border: `1px solid ${inLib ? 'var(--gold-dim)' : 'var(--border)'}`,
    background: inLib ? 'rgba(201,168,108,0.06)' : 'transparent',
    position: 'relative',
  };

  return (
    <div style={cardStyle}>
      {inLib && (
        <div style={{
          position: 'absolute',
          top: -8,
          right: -8,
          background: 'var(--gold)',
          color: '#1a1a1a',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.55rem',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          padding: '0.15rem 0.4rem',
          borderRadius: 3,
          boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
        }}>
          In your chapel
        </div>
      )}

      <div style={{
        width: 64,
        height: 64,
        background: cover ? `center/cover no-repeat url("${cover}")` : 'rgba(201,168,108,0.08)',
        border: `1px solid ${inLib ? 'rgba(201,168,108,0.5)' : 'var(--border)'}`,
        borderRadius: 2,
        marginBottom: 8,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.7rem',
      }}>
        {!cover && (item.type === 'book' ? '📖'
          : item.type === 'movie' ? '◻'
          : item.type === 'tv' ? '▣'
          : item.type === 'song' ? '♪'
          : item.type === 'poem' ? '✦'
          : item.type === 'artwork' ? '🖼'
          : item.type === 'article' ? '◈'
          : '·')}
      </div>

      <div style={{
        fontFamily: 'EB Garamond, Georgia, serif',
        fontStyle: 'italic',
        fontSize: '0.86rem',
        lineHeight: 1.25,
        color: 'var(--text)',
        marginBottom: 3,
        wordBreak: 'break-word',
      }}>
        {item.title}
      </div>
      {creator && (
        <div style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.6rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.04em',
          lineHeight: 1.3,
        }}>
          {creator}{item.year ? ` · ${item.year}` : ''}
        </div>
      )}
      {item.reason && (
        <div style={{
          fontFamily: 'EB Garamond, Georgia, serif',
          fontStyle: 'italic',
          fontSize: '0.7rem',
          color: 'var(--gold-dim)',
          marginTop: 6,
          lineHeight: 1.4,
        }}>
          {item.reason}
        </div>
      )}

      {/* Footer links */}
      <div style={{ display: 'flex', gap: '0.5rem', marginTop: 7, fontFamily: 'var(--font-mono)', fontSize: '0.6rem', letterSpacing: '0.04em' }}>
        {inLib && (
          <button
            onClick={() => onOpenInLibrary(item)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--gold)',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Open →
          </button>
        )}
        <a
          href={wikiUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--text-muted)', textDecoration: 'none' }}
        >
          Look up ↗
        </a>
      </div>
    </div>
  );
}

// ─── Tree column with stem lines ──────────────────────────────────────────

function Branch({ items, position, onOpenInLibrary }) {
  if (!items || items.length === 0) {
    return (
      <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
        no {position === 'top' ? 'ancestors' : 'descendants'} traced
      </div>
    );
  }
  return (
    <div style={{
      display: 'flex',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'flex-start',
      gap: '1rem 1.25rem',
      position: 'relative',
      paddingTop: position === 'bottom' ? '1.5rem' : 0,
      paddingBottom: position === 'top' ? '1.5rem' : 0,
      maxWidth: 1100,
    }}>
      {items.map((item, i) => (
        <LineageCard
          key={`${item.title}-${item.creator || ''}-${i}`}
          item={item}
          onOpenInLibrary={onOpenInLibrary}
        />
      ))}
    </div>
  );
}

// Vertical line connecting the chosen work to ancestors / descendants
function Stem() {
  return (
    <div style={{
      width: 1,
      height: 32,
      background: 'rgba(201,168,108,0.45)',
      margin: '0 auto',
    }} />
  );
}

// ─── Search bar ───────────────────────────────────────────────────────────

function SearchBar({ nodes, onPick, value, onChange }) {
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [];
    return nodes
      .filter(n => {
        const hay = `${n.title} ${n.author || n.artist || n.director || n.creator || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [nodes, value]);

  return (
    <div style={{ position: 'relative', flex: 1, maxWidth: 560 }}>
      <input
        className="viz-prompt-input"
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search your library by title or author…"
        style={{ width: '100%' }}
      />
      {open && matches.length > 0 && (
        <div style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          right: 0,
          maxHeight: 320,
          overflowY: 'auto',
          background: 'var(--surface, #181818)',
          border: '1px solid var(--border)',
          borderRadius: 4,
          marginTop: 4,
          zIndex: 20,
          boxShadow: '0 8px 20px rgba(0,0,0,0.5)',
        }}>
          {matches.map(n => (
            <button
              key={n.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onPick(n); setOpen(false); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                width: '100%',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--border)',
                color: 'var(--text)',
                padding: '0.5rem 0.75rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{TYPE_ICONS[n.type] || '•'}</span>
              <span style={{ fontFamily: 'EB Garamond, Georgia, serif', fontStyle: 'italic', fontSize: '0.95rem' }}>
                {n.title}
              </span>
              {(n.author || n.artist || n.director || n.creator) && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  · {n.author || n.artist || n.director || n.creator}
                </span>
              )}
              {n.year && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                  {n.year}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────

export default function Lineage() {
  const { canWrite } = useAuth();
  const [nodes, setNodes] = useState([]);
  const [loadingNodes, setLoadingNodes] = useState(true);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const [lineage, setLineage] = useState(null); // { ancestors, descendants, generatedAt? }
  const [loadingLineage, setLoadingLineage] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getNodes({ limit: 1000, slim: 1 })
      .then(({ nodes: n }) => setNodes(n || []))
      .catch(() => {})
      .finally(() => setLoadingNodes(false));
  }, []);

  // When chosen changes, fetch cached lineage if present
  useEffect(() => {
    if (!chosen) { setLineage(null); return; }
    setLineage(null);
    setLoadingLineage(true);
    setError(null);
    getLineage(chosen.id)
      .then(setLineage)
      .catch(() => setLineage(null))
      .finally(() => setLoadingLineage(false));
  }, [chosen]);

  async function handleGenerate() {
    if (!chosen || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateLineageForNode(chosen.id);
      setLineage(result);
    } catch (err) {
      setError(err.message || 'Failed to generate lineage');
    }
    setGenerating(false);
  }

  async function handleRegenerate() {
    if (!chosen || generating) return;
    setGenerating(true);
    setError(null);
    try {
      await clearLineage(chosen.id);
    } catch (_) {}
    try {
      const result = await generateLineageForNode(chosen.id);
      setLineage(result);
    } catch (err) {
      setError(err.message || 'Failed to regenerate');
    }
    setGenerating(false);
  }

  function pick(n) {
    setChosen(n);
    setQuery(n.title);
  }

  return (
    <div className="page" style={{ paddingBottom: '4rem' }}>
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: '0 0 auto' }}>
          <h1 className="page-title">Lineage</h1>
          <p className="page-subtitle">Influences and echoes inside your library.</p>
        </div>
        <div style={{ flex: 1, minWidth: 280, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <SearchBar
            nodes={nodes}
            value={query}
            onChange={setQuery}
            onPick={pick}
          />
          {chosen && canWrite && lineage && (
            <button
              className="btn btn-ghost"
              onClick={handleRegenerate}
              disabled={generating}
              style={{ fontSize: '0.75rem' }}
              title="Discard cache and ask Claude again"
            >
              {generating ? '…' : '↻ Regenerate'}
            </button>
          )}
        </div>
      </div>

      {loadingNodes && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>loading library…</div>
      )}

      {!chosen && !loadingNodes && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', textAlign: 'center', padding: '4rem 1rem', maxWidth: 600, margin: '0 auto', lineHeight: 1.6 }}>
          Pick a work and Chapel traces its lineage through world art and intellectual history — ancestors that shaped it and descendants it shaped. Discoveries you might not yet have. Anything already in your chapel is highlighted in gold.
        </div>
      )}

      {chosen && (
        <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
          {/* Top branch — ancestors */}
          {lineage && <Branch items={lineage.ancestors} position="top" onOpenInLibrary={(it) => it.libraryId && (window.location.href = `/node/${it.libraryId}`)} />}
          {lineage && lineage.ancestors?.length > 0 && <Stem />}

          {/* Chosen work — focus card */}
          <div style={{
            border: '1px solid var(--gold-dim)',
            borderRadius: 4,
            padding: '0.85rem 1.1rem',
            background: 'rgba(201,168,108,0.06)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            maxWidth: 480,
          }}>
            {(chosen.imageUrl || chosen.coverUrl) && (
              <img
                src={chosen.imageUrl || chosen.coverUrl}
                alt=""
                style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.6rem',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: 'var(--text-muted)',
              }}>
                {TYPE_ICONS[chosen.type]} {chosen.type}
              </div>
              <div style={{
                fontFamily: 'EB Garamond, Georgia, serif',
                fontStyle: 'italic',
                fontSize: '1.15rem',
                color: 'var(--gold)',
                lineHeight: 1.25,
              }}>
                {chosen.title}
              </div>
              {chosen.author && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                  {chosen.author}{chosen.year ? ` · ${chosen.year}` : ''}
                </div>
              )}
              <Link to={`/node/${chosen.id}`} style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--gold)', textDecoration: 'none', marginTop: 4, display: 'inline-block' }}>
                Open →
              </Link>
            </div>
          </div>

          {/* Bottom stem + branch — descendants */}
          {lineage && lineage.descendants?.length > 0 && <Stem />}
          {lineage && <Branch items={lineage.descendants} position="bottom" onOpenInLibrary={(it) => it.libraryId && (window.location.href = `/node/${it.libraryId}`)} />}

          {/* States */}
          {loadingLineage && (
            <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '1rem' }}>loading lineage…</div>
          )}

          {!loadingLineage && !lineage && !generating && (
            <div style={{ marginTop: '1rem', textAlign: 'center', maxWidth: 460 }}>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
                No lineage cached for this work yet.
              </p>
              {canWrite ? (
                <button className="btn btn-primary" onClick={handleGenerate}>
                  Trace lineage
                </button>
              ) : (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                  Sign in as the owner to generate.
                </p>
              )}
            </div>
          )}

          {generating && (
            <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '1rem' }}>
              tracing lineage…
            </div>
          )}

          {error && !generating && (
            <div style={{ color: '#e05555', marginTop: '1rem' }}>{error}</div>
          )}
        </div>
      )}

    </div>
  );
}
