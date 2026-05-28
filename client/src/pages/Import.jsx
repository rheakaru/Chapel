import React, { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { fetchFeed, fetchArena, extractArticle, importArenaBlock } from '../api.js';
import useAuth from '../useAuth.js';

export default function Import() {
  const { canWrite, ready } = useAuth();
  const navigate = useNavigate();
  if (ready && !canWrite) {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Sign in to import</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            Importing requires the owner account.
          </p>
          <Link to="/library" className="btn btn-ghost" style={{ marginTop: '0.75rem' }}>← Back to chapel</Link>
        </div>
      </div>
    );
  }
  const [tab, setTab] = useState('substack'); // substack | medium | twitter | arena
  const [input, setInput] = useState('');
  const [arenaToken, setArenaToken] = useState(() => localStorage.getItem('chapel-arena-token') || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [items, setItems] = useState([]); // for feeds
  const [blocks, setBlocks] = useState([]); // for are.na
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' });
  const abortRef = useRef(false);

  function switchTab(t) {
    setTab(t);
    setInput('');
    setError(null);
    setItems([]);
    setBlocks([]);
    setProgress({ done: 0, total: 0, current: '' });
  }

  async function handleFetchFeed() {
    if (!input.trim()) return;
    setLoading(true);
    setError(null);
    setItems([]);
    try {
      const { items: fetched } = await fetchFeed(input.trim(), tab);
      setItems(fetched);
      if (fetched.length === 0) setError('No articles found in this feed.');
    } catch (err) {
      setError(err.message || 'Failed to fetch feed');
    } finally {
      setLoading(false);
    }
  }

  async function handleFetchArena() {
    if (!input.trim()) return;
    setLoading(true);
    setError(null);
    setBlocks([]);
    try {
      if (arenaToken) localStorage.setItem('chapel-arena-token', arenaToken);
      const { blocks: fetched } = await fetchArena(input.trim(), arenaToken || null);
      setBlocks(fetched);
      if (fetched.length === 0) setError('No blocks found for this user.');
    } catch (err) {
      setError(err.message || 'Failed to fetch Are.na data');
    } finally {
      setLoading(false);
    }
  }

  async function handleImportAll() {
    if (importing) {
      abortRef.current = true;
      return;
    }
    abortRef.current = false;
    setImporting(true);

    const list = (tab === 'arena' ? blocks : items).filter(x => !x.alreadyImported);
    setProgress({ done: 0, total: list.length, current: '' });

    for (let i = 0; i < list.length; i++) {
      if (abortRef.current) break;
      const item = list[i];
      const label = tab === 'arena' ? (item.title || item.content || item.sourceUrl || 'Untitled') : item.title;
      setProgress({ done: i, total: list.length, current: label });

      try {
        if (tab === 'arena') {
          await importArenaBlock(item);
        } else {
          // substack / medium — use article extraction
          await extractArticle(item.link);
        }
        // Mark as imported in the UI
        if (tab === 'arena') {
          setBlocks(prev => prev.map(b => b.id === item.id ? { ...b, alreadyImported: true } : b));
        } else {
          setItems(prev => prev.map(it => it.link === item.link ? { ...it, alreadyImported: true } : it));
        }
      } catch (_) {
        // Skip on error and move on
      }
    }

    setProgress(prev => ({ ...prev, done: prev.total, current: '' }));
    setImporting(false);
  }

  const feedItems = items;
  const arenaBlocks = blocks;
  const pendingCount = (tab === 'arena' ? arenaBlocks : feedItems).filter(x => !x.alreadyImported).length;

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Import from elsewhere</h1>
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
          <button className="btn btn-ghost" onClick={() => navigate('/library')}>← Back</button>
        </div>
      </div>

      <div style={{ maxWidth: 720 }}>
        {/* Tabs */}
        <div style={{ display: 'flex', gap: 0, marginBottom: '1.5rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
          <button className={`article-tab ${tab === 'substack' ? 'active' : ''}`} onClick={() => switchTab('substack')}>Substack</button>
          <button className={`article-tab ${tab === 'medium' ? 'active' : ''}`} onClick={() => switchTab('medium')}>Medium</button>
          <button className={`article-tab ${tab === 'arena' ? 'active' : ''}`} onClick={() => switchTab('arena')}>Are.na</button>
          <button className={`article-tab ${tab === 'twitter' ? 'active' : ''}`} onClick={() => switchTab('twitter')}>Twitter / X</button>
        </div>

        {/* Substack tab */}
        {tab === 'substack' && (
          <div>
            <label className="form-label">Substack URL or subdomain</label>
            <input
              className="form-input"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="e.g. yourname.substack.com or substack.com/@yourname"
              disabled={loading || importing}
            />
            <p className="form-hint">
              Accepts publication URLs (yourname.substack.com), profile URLs (substack.com/@yourname),
              or just the subdomain. Chapel fetches the RSS feed and imports each post with extracted
              ideas, quotes, and metadata.
            </p>
            <button className="btn btn-primary" onClick={handleFetchFeed} disabled={loading || !input.trim()} style={{ marginTop: '0.5rem' }}>
              {loading ? 'Fetching...' : 'Fetch posts'}
            </button>
          </div>
        )}

        {/* Medium tab */}
        {tab === 'medium' && (
          <div>
            <label className="form-label">Medium username or URL</label>
            <input
              className="form-input"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="@rheakaruturi or medium.com/@rheakaruturi"
              disabled={loading || importing}
            />
            <p className="form-hint">
              Enter your Medium handle (with or without @). Chapel fetches your RSS feed and imports each
              article with full extraction.
            </p>
            <button className="btn btn-primary" onClick={handleFetchFeed} disabled={loading || !input.trim()} style={{ marginTop: '0.5rem' }}>
              {loading ? 'Fetching...' : 'Fetch posts'}
            </button>
          </div>
        )}

        {/* Are.na tab */}
        {tab === 'arena' && (
          <div>
            <label className="form-label">Are.na username or profile URL</label>
            <input
              className="form-input"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="rhea-karuturi or are.na/rhea-karuturi"
              disabled={loading || importing}
            />

            <label className="form-label" style={{ marginTop: '0.85rem' }}>
              Access token <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontWeight: 400 }}>optional but recommended</span>
            </label>
            <input
              className="form-input"
              value={arenaToken}
              onChange={e => setArenaToken(e.target.value)}
              placeholder="Paste your Are.na personal access token"
              disabled={loading || importing}
              style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
            />
            <p className="form-hint">
              Without a token, Chapel can only see channels from your 10 most recent blocks (an Are.na limitation — their API requires auth to list all channels).
              To import everything: go to <a href="https://dev.are.na/oauth/applications" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-dim)', textDecoration: 'underline' }}>dev.are.na/oauth/applications</a>, create an app, and paste the access token here. It's free, takes 30 seconds, and stays in your browser.
            </p>
            <p className="form-hint">
              Text blocks become quotes, link blocks become articles (with full extraction), and image blocks become artworks.
            </p>
            <button className="btn btn-primary" onClick={handleFetchArena} disabled={loading || !input.trim()} style={{ marginTop: '0.5rem' }}>
              {loading ? 'Fetching...' : 'Fetch blocks'}
            </button>
          </div>
        )}

        {/* Twitter tab */}
        {tab === 'twitter' && (
          <div style={{ padding: '1.5rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', color: 'var(--text-dim)', fontSize: '1rem', lineHeight: 1.5, marginBottom: '0.6rem' }}>
              Twitter / X isn't currently supported.
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Since 2023, Twitter removed free API access. Fetching your own tweets requires a paid developer
              subscription starting at $100/month. If you have an archive of your tweets (Settings → Download
              your Twitter data), I can add support for importing that .zip file instead — let me know.
            </div>
          </div>
        )}

        {error && <div className="error-msg" style={{ marginTop: '1rem' }}>{error}</div>}

        {/* Feed preview */}
        {tab !== 'arena' && tab !== 'twitter' && feedItems.length > 0 && (
          <div style={{ marginTop: '1.5rem' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
              Found {feedItems.length} posts {pendingCount > 0 && `(${pendingCount} new)`}
            </div>
            <div className="import-list">
              {feedItems.map((item, i) => (
                <div key={i} className={`import-item ${item.alreadyImported ? 'imported' : ''}`}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="import-item-title">{item.title}</div>
                    {item.pubDate && <div className="import-item-date">{new Date(item.pubDate).toLocaleDateString()}</div>}
                  </div>
                  {item.alreadyImported && <span className="import-item-status">✓ imported</span>}
                </div>
              ))}
            </div>
            {pendingCount > 0 && (
              <button className="btn btn-primary" onClick={handleImportAll} disabled={importing && !abortRef.current}
                style={{ marginTop: '1rem' }}>
                {importing
                  ? `Stop (${progress.done}/${progress.total})`
                  : `Import ${pendingCount} post${pendingCount !== 1 ? 's' : ''}`}
              </button>
            )}
          </div>
        )}

        {/* Arena preview */}
        {tab === 'arena' && arenaBlocks.length > 0 && (
          <div style={{ marginTop: '1.5rem' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
              Found {arenaBlocks.length} blocks {pendingCount > 0 && `(${pendingCount} new)`}
            </div>
            <div className="import-list">
              {arenaBlocks.slice(0, 100).map((b) => (
                <div key={b.id} className={`import-item ${b.alreadyImported ? 'imported' : ''}`}>
                  <span className="import-item-class">{b.class}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="import-item-title">{b.title || b.content?.slice(0, 80) || b.sourceUrl || 'Untitled'}</div>
                    {b.channelTitle && <div className="import-item-date">{b.channelTitle}</div>}
                  </div>
                  {b.alreadyImported && <span className="import-item-status">✓ imported</span>}
                </div>
              ))}
            </div>
            {pendingCount > 0 && (
              <button className="btn btn-primary" onClick={handleImportAll} disabled={importing && !abortRef.current}
                style={{ marginTop: '1rem' }}>
                {importing
                  ? `Stop (${progress.done}/${progress.total})`
                  : `Import ${pendingCount} block${pendingCount !== 1 ? 's' : ''}`}
              </button>
            )}
          </div>
        )}

        {/* Progress */}
        {importing && progress.current && (
          <div style={{
            marginTop: '0.75rem', fontFamily: 'var(--font-mono)', fontSize: '0.72rem',
            color: 'var(--text-dim)', padding: '0.4rem 0.6rem',
            background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)',
          }}>
            Importing: {progress.current}
            <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
              ({progress.done + 1} of {progress.total})
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
