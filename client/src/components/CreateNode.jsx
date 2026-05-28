import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AutocompleteInput from './AutocompleteInput.jsx';
import RichTextEditor from './RichTextEditor.jsx';
import CandleFlame from './CandleFlame.jsx';
import { createNode, fetchMetadata, uploadArtworkImage } from '../api.js';

const TYPES = [
  { value: 'book',    label: '📖 Book',    hint: 'Search by title or author — e.g. "Love in the Time of Cholera"' },
  { value: 'artwork', label: '🖼 Artwork',  hint: 'Upload a photo of the artwork, or enter the title' },
  { value: 'poem',    label: '✦ Poem',     hint: 'Search by title or poet — e.g. "Funeral Blues" or "Auden"' },
  { value: 'article', label: '◈ Article',  hint: 'For articles, use the Article page (+ Article button) to extract from a URL' },
  { value: 'song',    label: '♪ Song',     hint: 'Search by title or artist — e.g. "Bohemian Rhapsody"' },
  { value: 'movie',   label: '◻ Movie',    hint: 'Search by title — e.g. "Eternal Sunshine of the Spotless Mind"' },
  { value: 'tv',      label: '▣ TV Show',  hint: 'Search by title — e.g. "Fleabag"' },
  { value: 'quote',   label: '❝ Quote',    hint: 'Paste or type the quote, then add who said it' },
];

const PLACEHOLDERS = {
  book: 'Start typing a book title or author…',
  poem: 'Start typing a poem title or poet…',
  song: 'Start typing a song title or artist…',
  movie: 'Start typing a movie title…',
  tv: 'Start typing a TV show title…',
  artwork: 'Artwork title — e.g. "Starry Night"',
};

function MetadataPreview({ meta }) {
  if (!meta) return null;
  const cover = meta.coverUrl || meta.imageUrl || null;
  const sub = [
    meta.author || meta.artist || meta.director || meta.creator,
    meta.year,
    (meta.genres || []).slice(0, 2).join(', '),
  ].filter(Boolean).join(' · ');
  return (
    <div className="metadata-preview">
      {cover && <img src={cover} alt="" />}
      <div className="metadata-preview-text">
        <div className="metadata-preview-title">{meta.title}</div>
        {sub && <div className="metadata-preview-sub">{sub}</div>}
      </div>
    </div>
  );
}

export default function CreateNode({ initialType, onCreated }) {
  const navigate = useNavigate();
  const [type, setType] = useState(initialType || 'book');
  const [title, setTitle] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [meta, setMeta] = useState(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [notes, setNotes] = useState('');
  const [dateAdded, setDateAdded] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [litNode, setLitNode] = useState(null);

  const currentType = TYPES.find(t => t.value === type);

  function handleTypeChange(e) {
    setType(e.target.value);
    setTitle(''); setSelectedId(null); setMeta(null); setImageFile(null); setImagePreview(null); setError(null);
  }

  async function handleSelect(item) {
    setSelectedId(item.id);
    setMetaLoading(true);
    try {
      const { meta: m } = await fetchMetadata(type, item.id);
      setMeta(m);
    } catch (_) {
      setMeta({ title: item.label, year: item.year ? Number(item.year) : null });
    }
    setMetaLoading(false);
  }

  function handleImageChange(e) {
    const file = e.target.files[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title && !meta?.title) {
      setError(type === 'quote'
        ? 'Please enter the quote text.'
        : type === 'artwork'
          ? 'Please upload an image or enter a title.'
          : `Please enter a ${type} title, or search and select one from the results.`
      );
      return;
    }
    setSaving(true); setError(null);
    try {
      const metadata = { ...(meta || {}), title: meta?.title || title };
      const { node } = await createNode({ type, metadata, notes, dateAdded: dateAdded || null });
      if (type === 'artwork' && imageFile) {
        const reader = new FileReader();
        reader.onload = async (ev) => {
          const base64 = ev.target.result.split(',')[1];
          await uploadArtworkImage(node.id, base64, imageFile.type);
        };
        reader.readAsDataURL(imageFile);
      }
      if (onCreated) { onCreated(node); return; }
      setLitNode(node);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const isQuote = type === 'quote';
  const isArtwork = type === 'artwork';
  const isArticle = type === 'article';

  return (
    <>
      {litNode && (
        <CandleFlame title={litNode.title} onDone={() => navigate(`/node/${litNode.id}`)} />
      )}

      <form className="create-form" onSubmit={handleSubmit}>
        <div className="form-section">
          <label className="form-label">What are you adding?</label>
          <select className="form-input form-select" value={type} onChange={handleTypeChange}>
            {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          {currentType?.hint && (
            <p className="form-hint">{currentType.hint}</p>
          )}
        </div>

        {isArticle ? (
          <div className="form-section" style={{ padding: '1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
            <p style={{ fontFamily: 'var(--font-serif)', fontSize: '1rem', color: 'var(--text-dim)', lineHeight: 1.5, marginBottom: '0.75rem' }}>
              For articles, use the dedicated <strong style={{ color: 'var(--gold)' }}>+ Article</strong> page — paste any URL and Chapel extracts the title, author, ideas, and quotes automatically.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/article')}>Go to + Article</button>
          </div>
        ) : isArtwork ? (
          <div className="form-section">
            <label className="form-label">Upload a photo of the artwork</label>
            <input type="file" accept="image/*" className="form-input" onChange={handleImageChange} style={{ padding: '0.4rem 0.6rem' }} />
            {imagePreview && <img src={imagePreview} alt="preview" style={{ marginTop: '0.75rem', maxWidth: 200, borderRadius: 4 }} />}
            <p className="form-hint">
              Claude will identify the artwork (title, artist, year, medium).
              For multiple artworks at once, use <strong>Light many → Artworks</strong>.
            </p>
            <div style={{ marginTop: '0.75rem' }}>
              <label className="form-label">Or enter title manually</label>
              <input className="form-input" value={title} onChange={e => setTitle(e.target.value)} placeholder='e.g. "Starry Night" or "Untitled (Rothko)"' />
            </div>
          </div>
        ) : isQuote ? (
          <div className="form-section">
            <label className="form-label">The quote</label>
            <textarea className="form-input" rows={4} value={title} onChange={e => setTitle(e.target.value)}
              placeholder='"Every touch is a modified blow." — Anne Carson'
              style={{ resize: 'vertical' }} />
            <p className="form-hint">Paste the full quote. You can add context and your thoughts in the notes section below.</p>
            <label className="form-label" style={{ marginTop: '0.75rem' }}>Who said it <span className="date-optional">optional</span></label>
            <input className="form-input" value={meta?.author || ''} onChange={e => setMeta(m => ({ ...(m||{}), author: e.target.value }))} placeholder="e.g. Anne Carson, Virginia Woolf" />
            <label className="form-label" style={{ marginTop: '0.75rem' }}>Source <span className="date-optional">optional</span></label>
            <input className="form-input" value={meta?.source || ''} onChange={e => setMeta(m => ({ ...(m||{}), source: e.target.value }))} placeholder="Book title, speech, article URL…" />
          </div>
        ) : (
          <div className="form-section">
            <label className="form-label">Title</label>
            <AutocompleteInput
              type={type}
              value={title}
              onChange={setTitle}
              onSelect={handleSelect}
              placeholder={PLACEHOLDERS[type]}
            />
            {metaLoading && <div className="form-hint" style={{ color: 'var(--gold-dim)' }}>Finding details…</div>}
            {!metaLoading && title.length >= 3 && !meta && !selectedId && (
              <div className="form-hint">
                Type at least 2 characters and select from the results. If it's not found, just type the full title and submit — you can add details later.
              </div>
            )}
            <MetadataPreview meta={meta} />
          </div>
        )}

        <div className="form-section">
          <label className="form-label">Your thoughts <span className="date-optional">optional — what did it do to you?</span></label>
          <RichTextEditor content={notes} onChange={setNotes} placeholder="Write about how this work made you feel, what it made you think about, or why it matters to you…" />
        </div>

        <div className="form-section">
          <label className="form-label">When did you experience it? <span className="date-optional">optional — leave blank for old favourites</span></label>
          <input type="date" className="form-input" value={dateAdded} onChange={e => setDateAdded(e.target.value)} style={{ maxWidth: 200 }} />
        </div>

        {error && <div className="error-msg" style={{ marginTop: '0.5rem' }}>{error}</div>}

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Adding…' : 'Add to Chapel'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>
        </div>
      </form>
    </>
  );
}
