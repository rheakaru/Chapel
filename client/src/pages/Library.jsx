import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';

const ONBOARDING_KEY = 'chapel-library-onboarding-dismissed';
import NodeCard from '../components/NodeCard.jsx';
import CreateNode from '../components/CreateNode.jsx';
import BulkCreate from '../components/BulkCreate.jsx';
import { getNodes, fleshOutNode, identifyArtwork as identifyArtworkApi } from '../api.js';
import useAuth from '../useAuth.js';

const ALL_TYPES = ['artwork', 'book', 'poem', 'article', 'song', 'movie', 'tv', 'quote'];
const TYPE_LABELS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

const BATCH_SIZE = 60;

export default function Library() {
  const { canWrite } = useAuth();
  const [params, setParams] = useSearchParams();
  const [allNodes, setAllNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const sentinelRef = useRef(null);

  // Fetch-all-details state
  const [fetching, setFetching] = useState(false);
  const [fetchProgress, setFetchProgress] = useState({ done: 0, total: 0, current: '' });
  const abortRef = useRef(false);

  const mode = params.get('add') === '1' ? 'add'
    : params.get('bulk') === '1' ? 'bulk'
    : 'list';

  // Load all nodes once (slim payload)
  useEffect(() => {
    if (mode !== 'list') return;
    setLoading(true);
    getNodes({ limit: 1000, slim: 1 })
      .then(({ nodes: n }) => setAllNodes(n))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [mode]);

  // Client-side type filter
  const filteredNodes = useMemo(() => {
    if (!typeFilter) return allNodes;
    return allNodes.filter(n => n.type === typeFilter);
  }, [allNodes, typeFilter]);

  // Reset visible count when filter changes
  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [typeFilter]);

  // Lazy load: observe sentinel to load more
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && visibleCount < filteredNodes.length) {
        setVisibleCount(prev => Math.min(prev + BATCH_SIZE, filteredNodes.length));
      }
    }, { rootMargin: '400px' });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleCount, filteredNodes.length]);

  const visibleNodes = filteredNodes.slice(0, visibleCount);

  // Type counts
  const typeCounts = useMemo(() => {
    const counts = {};
    for (const n of allNodes) {
      counts[n.type] = (counts[n.type] || 0) + 1;
    }
    return counts;
  }, [allNodes]);

  const shellNodes = filteredNodes.filter(n => n.shell);

  async function handleFetchAll() {
    if (fetching) {
      abortRef.current = true;
      return;
    }

    abortRef.current = false;
    setFetching(true);
    const pending = [...shellNodes];
    setFetchProgress({ done: 0, total: pending.length, current: '' });

    for (let i = 0; i < pending.length; i++) {
      if (abortRef.current) break;
      const node = pending[i];
      setFetchProgress({ done: i, total: pending.length, current: node.title });

      try {
        let updated;
        if (node.type === 'artwork') {
          ({ node: updated } = await identifyArtworkApi(node.id));
        } else {
          ({ node: updated } = await fleshOutNode(node.id));
        }
        // Update in allNodes (slim fields only)
        setAllNodes(prev => prev.map(n => n.id === node.id ? {
          ...n,
          title: updated.title || n.title,
          author: updated.author || n.author,
          artist: updated.artist || n.artist,
          coverUrl: updated.coverUrl || n.coverUrl,
          imageUrl: updated.imageUrl || n.imageUrl,
          shell: false,
        } : n));
      } catch (_) {}
    }

    setFetchProgress(prev => ({ ...prev, done: prev.total, current: '' }));
    setFetching(false);
  }

  if ((mode === 'add' || mode === 'bulk') && !canWrite) {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Sign in to add</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            Chapel is view-only unless you're signed in as the owner.
          </p>
          <button className="btn btn-ghost" onClick={() => setParams({})} style={{ marginTop: '0.75rem' }}>← Back</button>
        </div>
      </div>
    );
  }

  if (mode === 'add') {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Light a node</h1>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
            <button className="btn btn-ghost" onClick={() => setParams({})}>← Back</button>
            <button className="btn btn-ghost" onClick={() => setParams({ bulk: '1' })}>Light many</button>
          </div>
        </div>
        <CreateNode />
      </div>
    );
  }

  if (mode === 'bulk') {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Light many nodes</h1>
          <div style={{ marginTop: '0.75rem' }}>
            <button className="btn btn-ghost" onClick={() => setParams({})}>← Back</button>
          </div>
        </div>
        <BulkCreate />
      </div>
    );
  }

  // Onboarding: first visit, chapel is empty
  if (!loading && allNodes.length === 0) {
    return (
      <div className="chapel-empty-screen">
        <div className="chapel-glow-orb" />
        <div className="chapel-empty-content">
          <p className="chapel-empty-text">
            Every piece of art that moved you<br />
            is a candle you lit without knowing it.
          </p>
          <p className="chapel-empty-subtext">
            Light them here.<br />
            See what they illuminate.
          </p>
          {canWrite && (
            <button className="btn btn-primary chapel-empty-cta" onClick={() => setParams({ add: '1' })}>
              Light your first node →
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title">Your Chapel</h1>
          <p className="page-subtitle">{filteredNodes.length} {typeFilter || 'candle'}{filteredNodes.length !== 1 ? 's' : ''} lit</p>
        </div>
        {canWrite && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {shellNodes.length > 0 && (
              <button
                className="btn btn-ghost"
                onClick={handleFetchAll}
                style={fetching ? { color: 'var(--gold)', borderColor: 'var(--gold-dim)' } : { color: 'var(--gold)' }}
              >
                {fetching
                  ? `Stop (${fetchProgress.done}/${fetchProgress.total})`
                  : `Fetch all details (${shellNodes.length})`
                }
              </button>
            )}
            <Link to="/article" className="btn btn-ghost">+ Article</Link>
            <Link to="/import" className="btn btn-ghost">Import feed</Link>
            <button className="btn btn-ghost" onClick={() => setParams({ bulk: '1' })}>Light many</button>
            <button className="btn btn-primary" onClick={() => setParams({ add: '1' })}>+ Add a work</button>
          </div>
        )}
      </div>

      {/* First-use onboarding banner */}
      {!localStorage.getItem(ONBOARDING_KEY) && allNodes.length < 20 && (
        <div className="onboarding-banner">
          <button className="onboarding-dismiss" onClick={() => { localStorage.setItem(ONBOARDING_KEY, '1'); window.location.reload(); }}>×</button>
          <div className="onboarding-title">Ways to add works to your Chapel</div>
          <div className="onboarding-options">
            <div className="onboarding-option">
              <strong>+ Add a work</strong> — add one book, poem, song, movie, artwork, or quote at a time. Search by title and Chapel fills in the details.
            </div>
            <div className="onboarding-option">
              <strong>Light many</strong> — bulk add. Paste a list of titles, upload a CSV of books, a spreadsheet of quotes, or drag & drop artwork photos.
            </div>
            <div className="onboarding-option">
              <strong>+ Article</strong> — paste any article URL or PDF. Chapel extracts the title, author, key ideas, and memorable quotes.
            </div>
            <div className="onboarding-option">
              <strong>Import feed</strong> — connect your Substack, Medium, or Are.na to import all your existing writing and collections.
            </div>
          </div>
        </div>
      )}

      {fetching && fetchProgress.current && (
        <div style={{
          fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-dim)',
          marginBottom: '0.75rem', padding: '0.4rem 0.6rem',
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)',
        }}>
          Fetching: {fetchProgress.current}
          <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
            ({fetchProgress.done + 1} of {fetchProgress.total})
          </span>
        </div>
      )}

      <div className="type-filters">
        <button className={`type-filter-btn ${!typeFilter ? 'active' : ''}`} onClick={() => setTypeFilter('')}>
          All <span style={{ opacity: 0.6, fontSize: '0.65rem' }}>{allNodes.length}</span>
        </button>
        {ALL_TYPES.map(t => (
          <button
            key={t}
            className={`type-filter-btn ${typeFilter === t ? 'active' : ''}`}
            onClick={() => setTypeFilter(typeFilter === t ? '' : t)}
          >
            {TYPE_LABELS[t]} {t} <span style={{ opacity: 0.6, fontSize: '0.65rem' }}>{typeCounts[t] || 0}</span>
          </button>
        ))}
      </div>

      {loading && <div className="loading">loading...</div>}

      {!loading && filteredNodes.length === 0 && typeFilter && (
        <div className="empty-state">
          No {typeFilter}s lit yet.
        </div>
      )}

      <div className="nodes-grid">
        {visibleNodes.map(node => <NodeCard key={node.id} node={node} />)}
      </div>

      {/* Sentinel for infinite scroll */}
      {visibleCount < filteredNodes.length && (
        <div ref={sentinelRef} style={{ height: 1 }} />
      )}
    </div>
  );
}
