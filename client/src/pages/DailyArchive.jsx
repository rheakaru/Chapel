import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const HISTORY_URL = '/api/visualizations/daily/history';

function formatDate(iso) {
  // iso is YYYY-MM-DD
  try {
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  } catch (_) {
    return iso;
  }
}

const ORIGIN = (typeof window !== 'undefined' && window.location.origin) || 'https://chapel-59b48.web.app';

function ShareBar({ date }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(null);

  const directUrl = `${ORIGIN}/embed/daily?date=${date}`;
  const iframeSnippet = `<iframe src="${directUrl}" width="100%" height="500" style="border:0;max-width:900px" loading="lazy" title="Chapel — ${date}"></iframe>`;

  async function copy(value, key) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch (_) {}
  }

  return (
    <div style={{ marginBottom: '0.6rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => setOpen(o => !o)}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.65rem',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            padding: '0.3rem 0.65rem',
            borderRadius: 3,
            cursor: 'pointer',
          }}
        >
          {open ? '× Close' : '↗ Share / embed'}
        </button>
        {open && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
            anyone can view — no login needed
          </span>
        )}
      </div>

      {open && (
        <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
              Direct link
            </div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                readOnly
                value={directUrl}
                onFocus={e => e.target.select()}
                style={{
                  flex: 1,
                  background: 'var(--surface-2, #181818)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  padding: '0.4rem 0.5rem',
                  borderRadius: 3,
                }}
              />
              <button
                onClick={() => copy(directUrl, 'url')}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--gold)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.65rem',
                  padding: '0.4rem 0.6rem',
                  borderRadius: 3,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {copied === 'url' ? '✓ Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
              Embed snippet
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'flex-start' }}>
              <textarea
                readOnly
                value={iframeSnippet}
                onFocus={e => e.target.select()}
                rows={2}
                style={{
                  flex: 1,
                  background: 'var(--surface-2, #181818)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  padding: '0.4rem 0.5rem',
                  borderRadius: 3,
                  resize: 'vertical',
                  lineHeight: 1.4,
                }}
              />
              <button
                onClick={() => copy(iframeSnippet, 'iframe')}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--gold)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.65rem',
                  padding: '0.4rem 0.6rem',
                  borderRadius: 3,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {copied === 'iframe' ? '✓ Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DailyArchive() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null); // date string

  useEffect(() => {
    fetch(HISTORY_URL)
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(({ items }) => {
        setItems(items || []);
        if (items && items.length) setSelected(items[0].date);
      })
      .catch(err => setError(err.message || 'Failed to load archive'));
  }, []);

  return (
    <div className="page" style={{ paddingBottom: '2rem' }}>
      <div className="page-header">
        <h1 className="page-title">Daily windows</h1>
        <p style={{ color: 'var(--text-muted)', marginTop: '0.4rem', fontSize: '0.9rem' }}>
          An archive of every constellation Chapel has drawn. One per day.
        </p>
      </div>

      {error && <div className="error-msg">{error}</div>}
      {items && items.length === 0 && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
          No windows yet. Come back tomorrow.
        </div>
      )}

      {items && items.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(260px, 320px) 1fr',
          gap: '1.5rem',
          alignItems: 'start',
        }}>
          {/* Left: list of days */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
            maxHeight: '75vh',
            overflowY: 'auto',
            paddingRight: '0.5rem',
          }}>
            {items.map(item => {
              const active = selected === item.date;
              return (
                <button
                  key={item.date}
                  onClick={() => setSelected(item.date)}
                  style={{
                    textAlign: 'left',
                    background: active ? 'rgba(201,168,108,0.12)' : 'transparent',
                    border: `1px solid ${active ? 'rgba(201,168,108,0.45)' : 'var(--border)'}`,
                    borderRadius: 3,
                    padding: '0.65rem 0.75rem',
                    cursor: 'pointer',
                    color: 'var(--text)',
                    fontFamily: 'inherit',
                  }}
                >
                  <div style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.65rem',
                    letterSpacing: '0.1em',
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                  }}>
                    {formatDate(item.date)} · {item.word || '—'}
                  </div>
                  <div style={{
                    fontFamily: 'var(--font-serif)',
                    fontStyle: 'italic',
                    fontSize: '1rem',
                    marginTop: 3,
                    lineHeight: 1.3,
                  }}>
                    {item.title || 'Untitled'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    {item.nodeCount} nodes · {item.connectionCount} threads
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: share bar + viz viewer */}
          <div>
            {selected && <ShareBar date={selected} />}
            <div style={{
              position: 'relative',
              height: '75vh',
              background: '#0a0a0a',
              border: '1px solid rgba(201,168,108,0.25)',
              borderRadius: 4,
              overflow: 'hidden',
            }}>
              {selected ? (
                <iframe
                  key={selected}
                  src={`/embed/daily?date=${selected}`}
                  title={`Daily window ${selected}`}
                  style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
                />
              ) : (
                <div style={{
                  position: 'absolute', inset: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--text-muted)', fontStyle: 'italic',
                }}>
                  pick a day
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!items && !error && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>loading archive…</div>
      )}

      <div style={{ marginTop: '1.5rem' }}>
        <Link to="/" className="btn btn-ghost">← Home</Link>
      </div>
    </div>
  );
}
