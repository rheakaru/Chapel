import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  generatePictorial,
  getSavedPictorials,
  savePictorial,
  deleteSavedPictorial,
} from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

// Size presets for work tokens — sized to flow with the text line, not dwarf it.
// At ~22px text, lineHeight ~33px: sm fits inline, md is ~1.5 lines, lg ~2 lines.
const SIZE_MAP = {
  sm: { thumb: 32 },
  md: { thumb: 52 },
  lg: { thumb: 80 },
};

export default function Pictorial() {
  const { canWrite } = useAuth();
  const [prompt, setPrompt] = useState('');
  const [spec, setSpec] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null); // selected work token
  const [saved, setSaved] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lightMode, setLightMode] = useState(false);

  useEffect(() => {
    getSavedPictorials().then(({ items }) => setSaved(items || [])).catch(() => {});
  }, []);

  async function handleGenerate(e) {
    e?.preventDefault();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    setSpec(null);
    setSelected(null);
    try {
      const { spec: s } = await generatePictorial(prompt.trim());
      setSpec(s);
    } catch (err) {
      setError(err.message || 'Failed to generate pictorial');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!spec || saving) return;
    setSaving(true);
    try {
      await savePictorial(prompt.trim(), spec);
      const { items } = await getSavedPictorials();
      setSaved(items || []);
    } catch (_) {}
    setSaving(false);
  }

  function loadSaved(entry) {
    setPrompt(entry.prompt);
    setSpec(entry.spec);
    setSelected(null);
    setShowLibrary(false);
  }

  async function handleDeleteSaved(id) {
    try {
      await deleteSavedPictorial(id);
      setSaved(prev => prev.filter(s => s.id !== id));
    } catch (_) {}
  }

  const bg = lightMode ? '#f5f2ed' : '#0a0a0a';
  const fg = lightMode ? '#3a2e18' : '#e2ddd5';
  const dim = lightMode ? '#6b5a3a' : 'rgba(226,221,213,0.6)';
  const goldDim = lightMode ? '#8a6b2a' : 'rgba(201,168,108,0.75)';

  const renderToken = useCallback((token, idx) => {
    if (token.type === 'word') {
      return (
        <span
          key={idx}
          style={{
            fontFamily: 'EB Garamond, Georgia, serif',
            fontSize: 'clamp(1.1rem, 2vw, 1.55rem)',
            color: fg,
            // Words inherit the wrapper's line-height; no per-word margins needed —
            // the natural word-space between consecutive <span>s carries us.
          }}
        >
          {token.text}
        </span>
      );
    }
    // work token — sits inline like a glyph, sized close to the text height
    const size = SIZE_MAP[token.size] || SIZE_MAP.md;
    const isSelected = selected?.id === token.id;
    const hasImg = !!(token.imageUrl || token.coverUrl);
    return (
      <span
        key={idx}
        onClick={() => setSelected(token)}
        title={`${token.title}${token.author ? ' · ' + token.author : ''}`}
        style={{
          display: 'inline-block',
          // Sit just below baseline so the work reads as part of the line,
          // not as a separate object floating above/below.
          verticalAlign: '-0.3em',
          margin: '0 0.15em',
          cursor: 'pointer',
          width: size.thumb,
          height: size.thumb,
          borderRadius: 3,
          background: hasImg
            ? `center/cover no-repeat url("${token.imageUrl || token.coverUrl}")`
            : (lightMode ? '#e9dfc6' : '#1a1a1a'),
          border: `1px solid ${isSelected ? 'var(--gold)' : (lightMode ? 'rgba(140,110,50,0.35)' : 'rgba(201,168,108,0.45)')}`,
          boxShadow: isSelected ? '0 0 0 2px rgba(201,168,108,0.45)' : 'none',
          transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
          color: fg,
          fontFamily: 'EB Garamond, Georgia, serif',
          fontStyle: 'italic',
          fontSize: size.thumb >= 60 ? '0.75rem' : '0.65rem',
          lineHeight: 1.15,
          textAlign: 'center',
          padding: hasImg ? 0 : '0.3em',
          overflow: 'hidden',
          whiteSpace: 'normal',
        }}
      >
        {!hasImg && (
          <span style={{
            display: '-webkit-box',
            WebkitLineClamp: size.thumb >= 60 ? 3 : 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}>
            {token.title}
          </span>
        )}
      </span>
    );
  }, [selected, lightMode, fg]);

  return (
    <div className="viz-page" style={{ background: bg, color: fg, minHeight: 'calc(100vh - 60px)' }}>
      <form className="viz-prompt-bar" onSubmit={handleGenerate}>
        <div style={{ flex: 1 }}>
          <input
            className="viz-prompt-input"
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder={canWrite ? 'A theme, quote, or question to compose…' : 'Sign in to compose new pictorials'}
            disabled={loading || !canWrite}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading || !prompt.trim() || !canWrite}>
          {loading ? 'Composing…' : 'Compose'}
        </button>
        {spec && canWrite && (
          <button type="button" className="btn btn-ghost" onClick={handleSave} disabled={saving} style={{ fontSize: '0.8rem' }}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
        {spec && (
          <button type="button" className="btn btn-ghost" onClick={() => setLightMode(!lightMode)} style={{ fontSize: '0.8rem' }}>
            {lightMode ? '◗ Dark' : '◑ Light'}
          </button>
        )}
      </form>

      <div style={{ position: 'relative', padding: '2rem clamp(1rem, 4vw, 3rem)', minHeight: '60vh' }}>
        {/* Title overlay */}
        {spec && (
          <div style={{ marginBottom: '2rem', textAlign: 'center', maxWidth: 720, marginLeft: 'auto', marginRight: 'auto' }}>
            <div style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              letterSpacing: '0.15em',
              color: dim,
            }}>
              Pictorial · {prompt}
            </div>
            <div style={{
              fontFamily: 'EB Garamond, Georgia, serif',
              fontStyle: 'italic',
              fontSize: '1.5rem',
              marginTop: 4,
              color: goldDim,
            }}>
              {spec.title}
            </div>
            {spec.subtitle && (
              <div style={{ fontSize: '0.9rem', color: dim, marginTop: 4 }}>
                {spec.subtitle}
              </div>
            )}
          </div>
        )}

        {/* Token flow */}
        {spec && (
          <div style={{
            lineHeight: 1.85,           // gives works a little vertical room without ballooning text gaps
            textAlign: 'justify',       // fills lines evenly so we don't get huge right-side gaps
            hyphens: 'auto',
            maxWidth: 760,
            margin: '0 auto',
            wordSpacing: '0.05em',
          }}>
            {spec.tokens.map((t, i) => (
              <React.Fragment key={i}>
                {renderToken(t, i)}
                {/* re-introduce a real space between every token so justify has flex points */}
                {i < spec.tokens.length - 1 ? ' ' : null}
              </React.Fragment>
            ))}
          </div>
        )}

        {loading && (
          <div className="viz-loading">
            <div style={{ fontSize: '1.1rem', marginBottom: '0.5rem', color: fg }}>Composing…</div>
            <div style={{ fontSize: '0.8rem', color: dim }}>Claude is choosing works and writing the line</div>
          </div>
        )}

        {!loading && !spec && !error && (
          <div className="viz-empty">
            <div style={{ fontSize: '1.3rem', fontStyle: 'italic', color: dim, marginBottom: '0.5rem' }}>
              A sentence built from your works.
            </div>
            <div style={{ fontSize: '0.85rem', color: dim, maxWidth: 460, lineHeight: 1.6 }}>
              Enter a theme. Claude will weave 4–10 works from your library into a phrase, where each work sits inside the language as visual punctuation.
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="viz-empty">
            <div style={{ color: '#e05555', marginBottom: '0.5rem' }}>{error}</div>
            <button className="btn btn-ghost" onClick={() => setError(null)}>Try again</button>
          </div>
        )}

        {/* Selected work panel */}
        {selected && (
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
              onClick={() => setSelected(null)}
              style={lightMode ? { color: '#6b5a3a' } : undefined}
            >×</button>
            <div className="map-preview-content">
              {(selected.imageUrl || selected.coverUrl) && (
                <img src={selected.imageUrl || selected.coverUrl} alt="" className="map-preview-cover" />
              )}
              <div className="map-preview-info">
                <div className="map-preview-type" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                  {TYPE_ICONS[selected.type_]} {selected.type_}
                </div>
                <div className="map-preview-title" style={lightMode ? { color: '#3a2e18' } : undefined}>
                  {selected.title}
                </div>
                {selected.author && (
                  <div className="map-preview-sub" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                    {selected.author}
                  </div>
                )}
                {selected.year && (
                  <div className="map-preview-sub" style={lightMode ? { color: '#6b5a3a' } : undefined}>
                    {selected.year}
                  </div>
                )}
                {selected.tags?.length > 0 && (
                  <div className="map-preview-tags">
                    {selected.tags.slice(0, 5).map(t => <span key={t} className="tag">{t}</span>)}
                  </div>
                )}
                <Link to={`/node/${selected.id}`} className="map-preview-link">Open →</Link>
              </div>
            </div>
          </div>
        )}

        {/* Saved library */}
        {saved.length > 0 && (
          <button
            className="viz-library-toggle"
            onClick={() => setShowLibrary(!showLibrary)}
          >
            {showLibrary ? '×' : `${saved.length} saved`}
          </button>
        )}

        {showLibrary && (
          <div className="viz-library-panel">
            <div className="viz-library-title">Saved pictorials</div>
            {saved.map((entry) => (
              <div key={entry.id} className="viz-library-item">
                <button className="viz-library-item-btn" onClick={() => loadSaved(entry)}>
                  <div className="viz-library-item-prompt">{entry.spec?.title || entry.prompt}</div>
                  <div className="viz-library-item-date">
                    {(entry.spec?.tokens || []).filter(t => t.type === 'work').length} works
                  </div>
                </button>
                {canWrite && (
                  <button className="viz-library-item-del" onClick={() => handleDeleteSaved(entry.id)}>×</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
