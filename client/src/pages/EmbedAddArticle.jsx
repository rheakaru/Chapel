import React, { useState } from 'react';

// Standalone embeddable "add article from URL" form.
// No navbar. Iframe-friendly. Route: /embed/add-article

// Hit the Cloud Function URL directly so extraction isn't killed by the
// 60s Firebase Hosting proxy timeout.
const EXTRACT_URL = 'https://us-central1-chapel-59b48.cloudfunctions.net/api/api/nodes/extract-article';
const CHAPEL_ORIGIN = 'https://chapel-59b48.web.app';

export default function EmbedAddArticle() {
  const params = new URLSearchParams(window.location.search);
  const lightMode = params.get('light') === '1' || params.get('theme') === 'light';

  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  async function handleSubmit(e) {
    e?.preventDefault();
    if (!url.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await fetch(EXTRACT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
      });
      if (!r.ok) {
        let msg = `Request failed (${r.status})`;
        try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
        throw new Error(msg);
      }
      const { node } = await r.json();
      setResult(node);
    } catch (err) {
      setError(err.message || 'Failed to extract article');
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setUrl('');
    setResult(null);
    setError(null);
  }

  const bg = lightMode ? '#f5f2ed' : '#0a0a0a';
  const fg = lightMode ? '#2a2418' : '#e2ddd5';
  const dim = lightMode ? '#6b5a3a' : 'rgba(201,168,108,0.7)';
  const muted = lightMode ? '#8a7a5a' : 'rgba(226,221,213,0.5)';
  const gold = '#c9a86c';
  const border = lightMode ? 'rgba(140,110,50,0.3)' : 'rgba(201,168,108,0.3)';

  return (
    <div
      style={{
        minHeight: '100vh',
        background: bg,
        color: fg,
        fontFamily: 'EB Garamond, Georgia, serif',
        padding: '1.25rem',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: 560, margin: '0 auto' }}>
        <div style={{
          fontFamily: '"DM Mono", monospace',
          fontSize: '0.65rem',
          textTransform: 'uppercase',
          letterSpacing: '0.15em',
          color: dim,
          marginBottom: 4,
        }}>
          chapel
        </div>
        <div style={{ fontSize: '1.3rem', fontStyle: 'italic', marginBottom: '1rem' }}>
          Light an article
        </div>

        {!result && (
          <form onSubmit={handleSubmit}>
            <label style={{
              display: 'block',
              fontFamily: '"DM Mono", monospace',
              fontSize: '0.65rem',
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              color: muted,
              marginBottom: 6,
            }}>
              Article or Google Doc URL
            </label>
            <input
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://..."
              disabled={loading}
              autoFocus
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.65rem 0.75rem',
                fontSize: '0.95rem',
                fontFamily: 'inherit',
                color: fg,
                background: lightMode ? '#fff' : '#1a1a1a',
                border: `1px solid ${border}`,
                borderRadius: 3,
                outline: 'none',
              }}
            />
            <p style={{ fontSize: '0.8rem', color: muted, marginTop: 8, lineHeight: 1.5 }}>
              Paste any article link or a public Google Doc link. Chapel extracts title, author,
              ideas, and quotes — without storing the full text.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
              <button
                type="submit"
                disabled={loading || !url.trim()}
                style={{
                  background: gold,
                  color: '#1a1a1a',
                  border: 'none',
                  padding: '0.55rem 1.1rem',
                  fontFamily: '"DM Mono", monospace',
                  fontSize: '0.8rem',
                  letterSpacing: '0.05em',
                  borderRadius: 3,
                  cursor: loading || !url.trim() ? 'not-allowed' : 'pointer',
                  opacity: loading || !url.trim() ? 0.6 : 1,
                }}
              >
                {loading ? 'Extracting…' : 'Light it'}
              </button>
            </div>
            {error && (
              <div style={{
                marginTop: '0.85rem',
                padding: '0.6rem 0.75rem',
                background: lightMode ? 'rgba(224,85,85,0.08)' : 'rgba(224,85,85,0.12)',
                border: `1px solid rgba(224,85,85,0.3)`,
                color: '#e05555',
                fontSize: '0.85rem',
                borderRadius: 3,
              }}>
                {error}
              </div>
            )}
          </form>
        )}

        {result && (
          <div>
            <div style={{
              fontFamily: '"DM Mono", monospace',
              fontSize: '0.65rem',
              color: dim,
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              marginBottom: 6,
            }}>
              ✦ lit · article
            </div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 400, margin: '0 0 0.3rem', lineHeight: 1.3 }}>
              {result.title}
            </h2>
            {result.author && (
              <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.8rem', color: muted, marginBottom: 4 }}>
                {result.author}
              </div>
            )}
            {result.sourceSiteName && (
              <div style={{ fontFamily: '"DM Mono", monospace', fontSize: '0.72rem', color: muted }}>
                {result.sourceSiteName}{result.publishedDate ? ` · ${result.publishedDate}` : ''}
              </div>
            )}
            {result.summary && (
              <div style={{
                fontStyle: 'italic',
                fontSize: '0.95rem',
                color: dim,
                lineHeight: 1.5,
                borderLeft: `2px solid ${gold}`,
                paddingLeft: '0.8rem',
                marginTop: '0.85rem',
              }}>
                {result.summary}
              </div>
            )}
            {(result.ideas || []).length > 0 && (
              <div style={{ marginTop: '0.9rem' }}>
                <div style={{
                  fontFamily: '"DM Mono", monospace',
                  fontSize: '0.6rem',
                  color: muted,
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  marginBottom: 6,
                }}>
                  ideas
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {result.ideas.slice(0, 12).map(i => (
                    <span key={i} style={{
                      fontSize: '0.72rem',
                      padding: '2px 8px',
                      border: `1px solid ${border}`,
                      borderRadius: 2,
                      color: dim,
                      fontFamily: '"DM Mono", monospace',
                    }}>
                      {i}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
              <a
                href={`${CHAPEL_ORIGIN}/node/${result.id}`}
                target="_top"
                rel="noopener"
                style={{
                  background: gold,
                  color: '#1a1a1a',
                  padding: '0.5rem 1rem',
                  fontFamily: '"DM Mono", monospace',
                  fontSize: '0.78rem',
                  letterSpacing: '0.05em',
                  borderRadius: 3,
                  textDecoration: 'none',
                }}
              >
                Open in Chapel →
              </a>
              <button
                onClick={reset}
                style={{
                  background: 'transparent',
                  border: `1px solid ${border}`,
                  color: fg,
                  padding: '0.5rem 1rem',
                  fontFamily: '"DM Mono", monospace',
                  fontSize: '0.78rem',
                  letterSpacing: '0.05em',
                  borderRadius: 3,
                  cursor: 'pointer',
                }}
              >
                Add another
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
