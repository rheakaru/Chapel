import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import RichTextEditor from '../components/RichTextEditor.jsx';
import { getNode, updateNode, deleteNode, fleshOutNode, autocomplete, fetchMetadata, extractIdeas, identifyArtwork as identifyArtworkApi, addConnection, removeConnection, getRelatedNodes, getNodes, fetchLinkMeta } from '../api.js';
import useAuth from '../useAuth.js';

// ─── Artwork gallery with reorder ───────────────────────────────────────────

function ArtworkGallery({ node, onReorder }) {
  const allImages = [node.imageUrl, ...(node.additionalImages || [])].filter(Boolean);
  const [images, setImages] = useState(allImages);
  const [dragIdx, setDragIdx] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Sync if node changes externally
  useEffect(() => {
    setImages([node.imageUrl, ...(node.additionalImages || [])].filter(Boolean));
    setDirty(false);
  }, [node.imageUrl, node.additionalImages]);

  function handleDragStart(idx) {
    setDragIdx(idx);
  }

  function handleDrop(targetIdx) {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const next = [...images];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(targetIdx, 0, moved);
    setImages(next);
    setDragIdx(null);
    setDirty(true);
  }

  async function handleSaveOrder() {
    setSaving(true);
    try {
      await onReorder(images);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  if (allImages.length <= 1) {
    // Single image or no images — just show the cover normally
    const cover = node.imageUrl || node.coverUrl || null;
    return cover
      ? <div className="node-detail-cover"><img src={cover} alt={node.title} /></div>
      : <div className="node-detail-cover-placeholder">🖼</div>;
  }

  return (
    <div>
      {/* Main image */}
      <div className="node-detail-cover" style={{ marginBottom: '0.75rem' }}>
        <img src={images[0]} alt={node.title} />
      </div>

      {/* Thumbnails for reordering */}
      <div className="artwork-gallery-thumbs">
        {images.map((url, i) => (
          <div
            key={url}
            className={`artwork-gallery-thumb ${i === 0 ? 'active' : ''} ${dragIdx === i ? 'dragging' : ''}`}
            draggable
            onDragStart={() => handleDragStart(i)}
            onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
            onDragLeave={(e) => { e.currentTarget.classList.remove('drag-over'); }}
            onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drag-over'); handleDrop(i); }}
          >
            <img src={url} alt={`Image ${i + 1}`} />
            <div className="artwork-gallery-thumb-num">{i + 1}</div>
          </div>
        ))}
      </div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
        Drag to reorder &middot; first image is the cover
      </div>
      {dirty && (
        <button className="btn btn-ghost" onClick={handleSaveOrder} disabled={saving}
          style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--gold)' }}>
          {saving ? 'Saving...' : 'Save order'}
        </button>
      )}
    </div>
  );
}

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

function MetaRow({ label, value }) {
  if (!value) return null;
  return <span><span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span> {value}</span>;
}

function buildMetaItems(node) {
  const items = [];
  switch (node.type) {
    case 'artwork':
      if (node.artist) items.push({ label: 'Artist', value: node.artist });
      if (node.year) items.push({ label: 'Year', value: node.year });
      if (node.medium) items.push({ label: 'Medium', value: node.medium });
      if (node.movement) items.push({ label: 'Movement', value: node.movement });
      if (node.museum) items.push({ label: 'Museum', value: node.museum });
      break;
    case 'book':
      if (node.author) items.push({ label: 'Author', value: node.author });
      if (node.year) items.push({ label: 'Year', value: node.year });
      if ((node.genres || []).length) items.push({ label: 'Genre', value: node.genres.slice(0,2).join(', ') });
      break;
    case 'poem':
      if (node.author) items.push({ label: 'Poet', value: node.author });
      if (node.year) items.push({ label: 'Year', value: node.year });
      if (node.lineCount) items.push({ label: 'Lines', value: node.lineCount });
      break;
    case 'article':
      if (node.author) items.push({ label: 'By', value: node.author });
      if (node.sourceSiteName) items.push({ label: 'From', value: node.sourceSiteName });
      if (node.publishedDate) items.push({ label: 'Published', value: node.publishedDate });
      if (node.pageCount) items.push({ label: 'Pages', value: node.pageCount });
      break;
    case 'song':
      if (node.artist) items.push({ label: 'Artist', value: node.artist });
      if (node.album) items.push({ label: 'Album', value: node.album });
      if (node.year) items.push({ label: 'Year', value: node.year });
      if ((node.genres || []).length) items.push({ label: 'Genre', value: node.genres.slice(0,2).join(', ') });
      break;
    case 'movie':
      if (node.director) items.push({ label: 'Director', value: node.director });
      if (node.year) items.push({ label: 'Year', value: node.year });
      if (node.country) items.push({ label: 'Country', value: node.country });
      if ((node.genres || []).length) items.push({ label: 'Genre', value: node.genres.slice(0,2).join(', ') });
      break;
    case 'tv':
      if (node.creator) items.push({ label: 'Creator', value: node.creator });
      if (node.year) items.push({ label: 'Started', value: node.year });
      if (node.seasons) items.push({ label: 'Seasons', value: node.seasons });
      if ((node.genres || []).length) items.push({ label: 'Genre', value: node.genres.slice(0,2).join(', ') });
      break;
    case 'quote':
      if (node.author) items.push({ label: 'By', value: node.author });
      if (node.source && !node.sourceUrl) items.push({ label: 'From', value: node.source });
      if (node.year) items.push({ label: 'Year', value: node.year });
      break;
  }
  return items;
}

// SVG: two candle flames, one tilting toward the other
function PassTheFlameIcon() {
  return (
    <svg viewBox="0 0 36 24" width="36" height="24" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '0.4rem' }}>
      {/* Left flame — upright */}
      <path d="M9 2 C7 6 5 10 6 14 C7 17 8 19 9 20 C10 19 11 17 12 14 C13 10 11 6 9 2 Z" fill="#c9a86c" opacity="0.7" />
      <rect x="8" y="20" width="2" height="3" rx="1" fill="#4a3820" />
      {/* Right flame — tilting left toward first */}
      <path d="M27 3 C25.5 7 23 11 24 15 C25 18 26 20 27 21 C28 20 29 18 29.5 15 C30.5 11 29 7 27 3 Z" fill="#c9a86c" opacity="0.5"
        style={{ transformOrigin: '27px 21px', transform: 'rotate(-18deg)' }}
      />
      <rect x="26" y="21" width="2" height="3" rx="1" fill="#4a3820" />
    </svg>
  );
}

// ─── Book search picker for refetching details ──────────────────────────────

function BookSearchPicker({ title, onSelect, onClose }) {
  const [query, setQuery] = useState(title || '');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [applying, setApplying] = useState(null); // id of the one being applied

  async function handleSearch() {
    if (!query.trim()) return;
    setSearching(true);
    setResults([]);
    try {
      const { results: r } = await autocomplete('book', query.trim());
      setResults(r || []);
    } catch (_) {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  // Search on mount
  React.useEffect(() => { handleSearch(); }, []);

  async function handlePick(item) {
    setApplying(item.id);
    try {
      const { meta } = await fetchMetadata('book', item.id);
      onSelect(meta);
    } catch (_) {
      alert('Failed to fetch details for this selection.');
    } finally {
      setApplying(null);
    }
  }

  return (
    <div className="book-search-picker">
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
        Choose the right edition
      </div>
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <input
          className="form-input"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSearch()}
          placeholder="Search by title or author..."
          style={{ flex: 1 }}
        />
        <button className="btn btn-ghost" onClick={handleSearch} disabled={searching}>
          {searching ? 'Searching...' : 'Search'}
        </button>
      </div>

      {searching && <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>Searching...</div>}

      {!searching && results.length === 0 && (
        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '0.9rem' }}>
          No results found. Try a different search.
        </div>
      )}

      <div className="book-search-results">
        {results.map(item => (
          <button
            key={item.id}
            className="book-search-option"
            onClick={() => handlePick(item)}
            disabled={applying !== null}
          >
            {item.coverUrl
              ? <img src={item.coverUrl} alt="" className="book-search-option-cover" />
              : <div className="book-search-option-cover-placeholder">📖</div>
            }
            <div className="book-search-option-info">
              <div className="book-search-option-title">{item.label}</div>
              <div className="book-search-option-sub">
                {[item.author, item.year].filter(Boolean).join(' · ')}
              </div>
            </div>
            {applying === item.id && (
              <span style={{ color: 'var(--gold)', fontFamily: 'var(--font-mono)', fontSize: '0.7rem', flexShrink: 0 }}>Applying...</span>
            )}
          </button>
        ))}
      </div>

      <div style={{ marginTop: '1rem' }}>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ─── Connections manager ────────────────────────────────────────────────────

function ConnectionsSection({ node, onUpdate }) {
  const [adding, setAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [label, setLabel] = useState('');
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [allNodes, setAllNodes] = useState([]);

  async function handleSearch() {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      // Search from pre-loaded slim nodes
      if (allNodes.length === 0) {
        const { nodes } = await getNodes({ limit: 1000, slim: 1 });
        setAllNodes(nodes);
        filterResults(nodes, searchQuery);
      } else {
        filterResults(allNodes, searchQuery);
      }
    } catch (_) {}
    setSearching(false);
  }

  function filterResults(nodes, q) {
    const lq = q.toLowerCase();
    const matches = nodes
      .filter(n => n.id !== node.id && (n.title || '').toLowerCase().includes(lq))
      .slice(0, 8);
    setSearchResults(matches);
  }

  async function handleAdd() {
    if (!selectedTarget || !label.trim()) return;
    try {
      const { node: updated } = await addConnection(node.id, selectedTarget.id, label.trim());
      onUpdate(updated);
      setAdding(false);
      setSelectedTarget(null);
      setLabel('');
      setSearchQuery('');
      setSearchResults([]);
    } catch (_) {}
  }

  async function handleRemove(targetId) {
    try {
      await removeConnection(node.id, targetId);
      const { node: updated } = await getNode(node.id);
      onUpdate(updated);
    } catch (_) {}
  }

  const connections = node.connections || [];

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          Connections
        </span>
        <button
          style={{ fontFamily: 'var(--font-mono)', fontSize: '0.55rem', color: 'var(--gold-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
          onClick={() => setAdding(!adding)}
        >{adding ? 'cancel' : '+ add'}</button>
      </div>

      {/* Existing connections */}
      {connections.length > 0 && (
        <div className="node-connections">
          {connections.map(c => (
            <Link key={c.targetId} to={`/node/${c.targetId}`} className="node-connection-chip">
              <span className="node-connection-label">{c.label}</span>
              <button className="node-connection-remove" onClick={(e) => { e.preventDefault(); handleRemove(c.targetId); }}>×</button>
            </Link>
          ))}
        </div>
      )}

      {/* Add connection form */}
      {adding && (
        <div style={{ marginTop: '0.5rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '0.6rem' }}>
          {!selectedTarget ? (
            <>
              <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <input className="form-input" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSearch()}
                  placeholder="Search for a work..." style={{ flex: 1, fontSize: '0.85rem', padding: '0.35rem 0.5rem' }} />
                <button className="btn btn-ghost" onClick={handleSearch} style={{ fontSize: '0.75rem' }}>
                  {searching ? '...' : 'Search'}
                </button>
              </div>
              {searchResults.map(r => (
                <button key={r.id} onClick={() => setSelectedTarget(r)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.3rem 0.4rem', background: 'none', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer', color: 'var(--text)', font: 'inherit', fontSize: '0.8rem' }}>
                  {TYPE_ICONS[r.type]} {r.title}
                </button>
              ))}
            </>
          ) : (
            <>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-dim)', marginBottom: '0.4rem' }}>
                {TYPE_ICONS[selectedTarget.type]} {selectedTarget.title}
              </div>
              <input className="form-input" value={label} onChange={e => setLabel(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleAdd()}
                placeholder="What connects them? (e.g. shared vulnerability)" style={{ fontSize: '0.85rem', padding: '0.35rem 0.5rem', marginBottom: '0.4rem' }} />
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button className="btn btn-primary" onClick={handleAdd} disabled={!label.trim()} style={{ fontSize: '0.75rem' }}>Connect</button>
                <button className="btn btn-ghost" onClick={() => { setSelectedTarget(null); setLabel(''); }} style={{ fontSize: '0.75rem' }}>Back</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Link extractor ─────────────────────────────────────────────────────────

function LinkExtractor({ notes, onLinksExtracted }) {
  const [extracting, setExtracting] = useState(false);
  const [links, setLinks] = useState([]);

  // Find URLs in notes HTML
  const urlRegex = /https?:\/\/[^\s<"']+/g;
  const plainNotes = (notes || '').replace(/<[^>]+>/g, ' ');
  const foundUrls = [...new Set((plainNotes.match(urlRegex) || []))];

  async function handleExtract() {
    if (foundUrls.length === 0) return;
    setExtracting(true);
    const results = [];
    for (const url of foundUrls.slice(0, 5)) {
      try {
        const meta = await fetchLinkMeta(url);
        results.push(meta);
      } catch (_) {
        results.push({ url, title: url, domain: new URL(url).hostname, favicon: null });
      }
    }
    setLinks(results);
    setExtracting(false);
    if (onLinksExtracted) onLinksExtracted(results);
  }

  if (foundUrls.length === 0) return null;

  return (
    <div style={{ marginTop: '0.75rem' }}>
      {links.length === 0 ? (
        <button className="btn btn-ghost" onClick={handleExtract} disabled={extracting}
          style={{ fontSize: '0.75rem', color: 'var(--gold-dim)' }}>
          {extracting ? 'Extracting...' : `Extract ${foundUrls.length} link${foundUrls.length > 1 ? 's' : ''}`}
        </button>
      ) : (
        <div className="extracted-links">
          {links.map((link, i) => (
            <a key={i} href={link.url} target="_blank" rel="noopener noreferrer" className="extracted-link">
              {link.favicon && <img src={link.favicon} alt="" className="extracted-link-icon" />}
              <div className="extracted-link-info">
                <div className="extracted-link-title">{link.title}</div>
                <div className="extracted-link-domain">{link.domain}</div>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Related works carousel ─────────────────────────────────────────────────

function RelatedCarousel({ nodeId }) {
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getRelatedNodes(nodeId)
      .then(({ related: r }) => setRelated(r || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [nodeId]);

  if (loading || related.length === 0) return null;

  return (
    <div style={{ marginTop: '2rem' }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
        Related works
      </div>
      <div className="related-carousel">
        {related.map(r => (
          <Link key={r.id} to={`/node/${r.id}`} className="related-card">
            {r.coverUrl
              ? <img src={r.coverUrl} alt="" className="related-card-img" />
              : <div className="related-card-placeholder">{TYPE_ICONS[r.type] || '○'}</div>
            }
            <div className="related-card-info">
              <div className="related-card-title">{r.title}</div>
              {r.author && <div className="related-card-sub">{r.author}</div>}
              <div className="related-card-tags">
                {r.sharedTags.slice(0, 2).map(t => <span key={t} className="tag" style={{ fontSize: '0.5rem', padding: '0.05rem 0.3rem' }}>{t}</span>)}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

export default function NodeDetail() {
  const { canWrite } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [node, setNode] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [fleshing, setFleshing] = useState(false);
  const [showSearchPicker, setShowSearchPicker] = useState(false);
  const [extractingIdeas, setExtractingIdeas] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaAuthor, setMetaAuthor] = useState('');
  const [metaYear, setMetaYear] = useState('');

  useEffect(() => {
    getNode(id)
      .then(({ node: n }) => { setNode(n); setNotes(n.notes || ''); })
      .catch(() => navigate('/library'))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSave() {
    setSaving(true);
    try {
      const { node: updated } = await updateNode(id, { notes });
      setNode(updated);
      setEditing(false);
    } finally { setSaving(false); }
  }

  async function handleFleshOut() {
    setFleshing(true);
    try {
      const { node: updated } = await fleshOutNode(id);
      setNode(updated);
    } catch (err) {
      // If auto-fetch fails, open the search picker so user can choose manually
      setShowSearchPicker(true);
    } finally {
      setFleshing(false);
    }
  }

  async function handlePickMeta(meta) {
    if (!meta) return;
    try {
      const updates = {
        metadata: {
          coverUrl: meta.coverUrl || null,
          author: meta.author || null,
          year: meta.year || null,
          genres: meta.genres || [],
          description: meta.description || null,
          olKey: meta.olKey || null,
          title: meta.title || node.title,
        },
        tags: [...new Set([...(node.tags || []), ...(meta.tags || [])])],
      };
      const { node: updated } = await updateNode(id, updates);
      // Also mark as not shell
      if (node.shell) {
        const { node: final } = await updateNode(id, { metadata: { shell: false } });
        setNode(final);
      } else {
        setNode(updated);
      }
      setShowSearchPicker(false);
    } catch (err) {
      alert('Failed to apply metadata.');
    }
  }

  async function handleAddTag() {
    const tag = tagInput.trim().toLowerCase();
    if (!tag || (node.tags || []).includes(tag)) { setTagInput(''); return; }
    try {
      const newTags = [...(node.tags || []), tag];
      const { node: updated } = await updateNode(id, { tags: newTags });
      setNode(updated);
      setTagInput('');
    } catch (_) {}
  }

  async function handleRemoveTag(tag) {
    try {
      const newTags = (node.tags || []).filter(t => t !== tag);
      const { node: updated } = await updateNode(id, { tags: newTags });
      setNode(updated);
    } catch (_) {}
  }

  function startEditingMeta() {
    setMetaTitle(node.title || '');
    setMetaAuthor(node.author || node.artist || node.director || node.creator || '');
    setMetaYear(node.year ? String(node.year) : '');
    setEditingMeta(true);
  }

  async function handleSaveMeta() {
    setSaving(true);
    try {
      const updates = { metadata: { title: metaTitle.trim() || node.title } };
      // Set the right creator field based on type
      if (node.type === 'book' || node.type === 'poem' || node.type === 'quote') {
        updates.metadata.author = metaAuthor.trim() || null;
      } else if (node.type === 'artwork') {
        updates.metadata.artist = metaAuthor.trim() || null;
      } else if (node.type === 'movie') {
        updates.metadata.director = metaAuthor.trim() || null;
      } else if (node.type === 'tv') {
        updates.metadata.creator = metaAuthor.trim() || null;
      } else if (node.type === 'song') {
        updates.metadata.artist = metaAuthor.trim() || null;
      } else if (node.type === 'article') {
        updates.metadata.author = metaAuthor.trim() || null;
      }
      if (metaYear.trim()) updates.metadata.year = parseInt(metaYear) || null;
      const { node: updated } = await updateNode(id, updates);
      setNode(updated);
      setEditingMeta(false);
    } finally { setSaving(false); }
  }

  async function handleIdentifyArtwork() {
    setIdentifying(true);
    try {
      const { node: updated } = await identifyArtworkApi(id);
      setNode(updated);
    } catch (err) {
      alert('Could not identify this artwork.');
    } finally {
      setIdentifying(false);
    }
  }

  async function handleExtractIdeas() {
    setExtractingIdeas(true);
    try {
      const { node: updated } = await extractIdeas(id);
      setNode(updated);
    } catch (err) {
      alert(err.message || 'Could not extract ideas. Make sure you have notes written first.');
    } finally {
      setExtractingIdeas(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Extinguish this candle from your chapel?')) return;
    await deleteNode(id);
    navigate('/library');
  }

  if (loading) return <div className="loading">loading…</div>;
  if (!node) return null;

  const cover = node.imageUrl || node.coverUrl || null;
  const metaItems = buildMetaItems(node);
  const isBook = node.type === 'book';

  return (
    <div className="page">
      <div style={{ marginBottom: '1.5rem' }}>
        <Link to="/library" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-dim)' }}>← Your Chapel</Link>
      </div>

      {showSearchPicker ? (
        <BookSearchPicker
          title={node.title}
          onSelect={handlePickMeta}
          onClose={() => setShowSearchPicker(false)}
        />
      ) : (
        <div className="node-detail">
          {/* Cover */}
          <div>
            {node.type === 'artwork' ? (
              <ArtworkGallery node={node} onReorder={async (images) => {
                const { node: updated } = await updateNode(id, {
                  metadata: {
                    imageUrl: images[0],
                    additionalImages: images.slice(1),
                  },
                });
                setNode(updated);
              }} />
            ) : cover ? (
              <div className="node-detail-cover"><img src={cover} alt={node.title} /></div>
            ) : (
              <div className="node-detail-cover-placeholder">{TYPE_ICONS[node.type] || '○'}</div>
            )}
          </div>

          {/* Info */}
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
              {TYPE_ICONS[node.type]} {node.type}
            </div>

            {editingMeta ? (
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ marginBottom: '0.5rem' }}>
                  <label style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Title</label>
                  <input className="form-input" value={metaTitle} onChange={e => setMetaTitle(e.target.value)} style={{ fontSize: '1.2rem', fontFamily: 'var(--font-serif)' }} />
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.5rem' }}>
                  <div style={{ flex: 2 }}>
                    <label style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      {node.type === 'movie' ? 'Director' : node.type === 'tv' ? 'Creator' : node.type === 'artwork' || node.type === 'song' ? 'Artist' : 'Author'}
                    </label>
                    <input className="form-input" value={metaAuthor} onChange={e => setMetaAuthor(e.target.value)} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Year</label>
                    <input className="form-input" value={metaYear} onChange={e => setMetaYear(e.target.value)} placeholder="e.g. 2024" type="number" />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="btn btn-primary" onClick={handleSaveMeta} disabled={saving} style={{ fontSize: '0.8rem' }}>{saving ? 'Saving…' : 'Save'}</button>
                  <button className="btn btn-ghost" onClick={() => setEditingMeta(false)} style={{ fontSize: '0.8rem' }}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                {node.type === 'quote'
                  ? <blockquote style={{ fontSize: '1.4rem', fontStyle: 'italic', lineHeight: 1.4, borderLeft: '2px solid var(--gold)', paddingLeft: '1rem', marginBottom: '0.75rem' }}>{node.title}</blockquote>
                  : <h1 className="node-detail-title">{node.title}</h1>
                }

                {/* Poem text */}
                {node.type === 'poem' && node.text && (
                  <pre style={{ fontFamily: 'var(--font-serif)', fontSize: '0.95rem', lineHeight: 1.7, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', margin: '0.75rem 0 1rem', borderLeft: '2px solid var(--gold-dim)', paddingLeft: '1rem', maxHeight: 400, overflowY: 'auto' }}>
                    {node.text}
                  </pre>
                )}

                {metaItems.length > 0 && (
                  <div className="node-detail-meta">
                    {metaItems.map(item => <MetaRow key={item.label} label={item.label} value={item.value} />)}
                    {node.dateAdded && <MetaRow label="Added" value={node.dateAdded} />}
                    <button onClick={startEditingMeta}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--gold-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                      edit details
                    </button>
                  </div>
                )}
                {metaItems.length === 0 && (
                  <button onClick={startEditingMeta}
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--gold-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: '0.3rem 0', marginBottom: '0.5rem' }}>
                    + Add author, year, and other details
                  </button>
                )}
              </>
            )}

            {(node.type === 'quote' || node.type === 'article') && node.sourceUrl && (
              <div style={{ marginTop: '0.5rem' }}>
                <a href={node.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-chip">
                  {node.sourceFavicon && <img src={node.sourceFavicon} alt="" className="source-chip-icon" />}
                  <span className="source-chip-title">{node.sourceTitle || node.source || node.sourceSiteName || node.sourceDomain || 'Source'}</span>
                  {node.sourceDomain && <span className="source-chip-domain">{node.sourceDomain}</span>}
                </a>
              </div>
            )}

            {node.type === 'article' && node.byMe && (
              <div style={{ marginTop: '0.4rem', fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--gold)', fontStyle: 'italic' }}>
                ✎ Written by you
              </div>
            )}

            {node.type === 'article' && node.summary && (
              <div style={{ marginTop: '0.75rem', fontFamily: 'var(--font-serif)', fontSize: '0.95rem', fontStyle: 'italic', color: 'var(--text-dim)', lineHeight: 1.5, borderLeft: '2px solid var(--gold-dim)', paddingLeft: '0.8rem' }}>
                {node.summary}
              </div>
            )}

            {node.type === 'article' && (node.quotes || []).length > 0 && (
              <div style={{ marginTop: '0.85rem' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.4rem' }}>Quotes</div>
                {node.quotes.map((q, i) => (
                  <blockquote key={i} style={{ fontFamily: 'var(--font-serif)', fontSize: '0.9rem', fontStyle: 'italic', color: 'var(--text)', borderLeft: '2px solid var(--gold)', paddingLeft: '0.8rem', margin: '0.5rem 0', lineHeight: 1.45 }}>
                    {q}
                  </blockquote>
                ))}
              </div>
            )}

            {(node.ideas || []).length > 0 && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>Ideas</div>
                <div className="tags">
                  {node.ideas.map(idea => <span key={idea} className="tag idea-tag">{idea}</span>)}
                </div>
              </div>
            )}

            <div style={{ marginTop: (node.ideas || []).length > 0 ? '0.4rem' : '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.3rem' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Tags</span>
                <button
                  style={{ fontFamily: 'var(--font-mono)', fontSize: '0.55rem', color: 'var(--gold-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() => setEditingTags(!editingTags)}
                >{editingTags ? 'done' : 'edit'}</button>
              </div>
              <div className="tags">
                {(node.tags || []).filter(t => !(node.ideas || []).includes(t)).map(tag => (
                  <span key={tag} className="tag" style={editingTags ? { cursor: 'pointer' } : undefined}>
                    {tag}
                    {editingTags && (
                      <button onClick={() => handleRemoveTag(tag)}
                        style={{ marginLeft: '0.3rem', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.6rem', padding: 0, fontFamily: 'var(--font-mono)' }}>x</button>
                    )}
                  </span>
                ))}
                {editingTags && (
                  <span className="tag" style={{ padding: 0, border: 'none', display: 'inline-flex', alignItems: 'center' }}>
                    <input
                      value={tagInput}
                      onChange={e => setTagInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleAddTag(); }}
                      placeholder="add tag..."
                      style={{
                        background: 'none', border: '1px solid var(--border)', borderRadius: '100px',
                        color: 'var(--text)', fontFamily: 'var(--font-mono)', fontSize: '0.65rem',
                        padding: '0.15rem 0.5rem', width: 100, outline: 'none',
                      }}
                    />
                  </span>
                )}
              </div>
            </div>

            <hr className="node-detail-divider" />

            {editing ? (
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>What it did to you</div>
                <RichTextEditor content={notes} onChange={setNotes} placeholder="Write something about this…" />
                <div className="node-actions">
                  <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
                  <button className="btn btn-ghost" onClick={() => { setEditing(false); setNotes(node.notes || ''); }}>Cancel</button>
                </div>
              </div>
            ) : (
              <div>
                {node.notes
                  ? <>
                      <div className="node-detail-notes" dangerouslySetInnerHTML={{ __html: node.notes }} />
                      <LinkExtractor notes={node.notes} />
                    </>
                  : <p style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Nothing written yet.</p>
                }
                <div className="node-actions">
                  {canWrite && <button className="btn btn-ghost" onClick={() => setEditing(true)}>Write about this</button>}
                  {canWrite && node.type === 'artwork' && node.shell && (
                    <button className="btn btn-ghost" onClick={handleIdentifyArtwork} disabled={identifying}
                      style={{ color: 'var(--gold)' }}>
                      {identifying ? 'Identifying…' : 'Identify artwork'}
                    </button>
                  )}
                  {canWrite && isBook && node.shell && (
                    <button className="btn btn-ghost" onClick={handleFleshOut} disabled={fleshing}
                      style={{ color: 'var(--gold)' }}>
                      {fleshing ? 'Fetching…' : 'Fetch details'}
                    </button>
                  )}
                  {canWrite && isBook && (
                    <button className="btn btn-ghost" onClick={() => setShowSearchPicker(true)}
                      style={{ color: 'var(--text-dim)' }}>
                      {node.shell ? 'Choose manually' : 'Refetch details'}
                    </button>
                  )}
                  {canWrite && node.notes && node.notes.replace(/<[^>]+>/g, '').trim().length >= 20 && (
                    <button className="btn btn-ghost" onClick={handleExtractIdeas} disabled={extractingIdeas}
                      style={{ color: 'var(--gold)' }}>
                      {extractingIdeas ? 'Extracting...' : (node.ideas?.length ? 'Re-extract ideas' : 'Extract ideas')}
                    </button>
                  )}
                  {canWrite && <button className="btn btn-danger" onClick={handleDelete}>Remove</button>}
                  <button
                    className="btn press-btn"
                    title="Pass the flame to someone. Coming soon."
                    disabled
                  >
                    <PassTheFlameIcon />
                    Pass the flame
                  </button>
                </div>
              </div>
            )}

            {/* Explicit connections */}
            <ConnectionsSection node={node} onUpdate={setNode} />

            {/* Related works carousel */}
            <RelatedCarousel nodeId={id} />
          </div>
        </div>
      )}
    </div>
  );
}
