import React, { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { extractArticle, extractPdf } from '../api.js';
import useAuth from '../useAuth.js';

function readFileAsBase64(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result.split(',')[1]);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export default function AddArticle() {
  const { canWrite, ready } = useAuth();
  const navigate = useNavigate();
  if (ready && !canWrite) {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Sign in to add</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            Adding articles requires the owner account.
          </p>
          <Link to="/library" className="btn btn-ghost" style={{ marginTop: '0.75rem' }}>← Back to chapel</Link>
        </div>
      </div>
    );
  }
  const [mode, setMode] = useState('url'); // 'url' | 'pdf'
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [progress, setProgress] = useState('');
  const fileRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  async function handleUrlSubmit(e) {
    e?.preventDefault();
    if (!url.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress('Fetching article...');

    try {
      const { node } = await extractArticle(url.trim());
      setProgress('');
      setResult(node);
    } catch (err) {
      setProgress('');
      setError(err.message || 'Failed to extract article');
    } finally {
      setLoading(false);
    }
  }

  async function handlePdfUpload(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please upload a PDF file.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress('Reading PDF...');

    try {
      const base64 = await readFileAsBase64(file);
      if (!base64) throw new Error('Could not read PDF');
      setProgress('Extracting text and ideas...');
      const { node } = await extractPdf(base64, file.name);
      setProgress('');
      setResult(node);
    } catch (err) {
      setProgress('');
      setError(err.message || 'Failed to extract PDF');
    } finally {
      setLoading(false);
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (file) handlePdfUpload(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handlePdfUpload(file);
  }

  function reset() {
    setUrl('');
    setResult(null);
    setError(null);
    setProgress('');
    if (fileRef.current) fileRef.current.value = '';
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Light an article</h1>
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
          <button className="btn btn-ghost" onClick={() => navigate('/library')}>← Back</button>
        </div>
      </div>

      <div style={{ maxWidth: 640 }}>
        {/* Mode tabs */}
        <div style={{ display: 'flex', gap: 0, marginBottom: '1.5rem', borderBottom: '1px solid var(--border)' }}>
          <button
            className={`article-tab ${mode === 'url' ? 'active' : ''}`}
            onClick={() => { setMode('url'); reset(); }}
          >
            From URL
          </button>
          <button
            className={`article-tab ${mode === 'pdf' ? 'active' : ''}`}
            onClick={() => { setMode('pdf'); reset(); }}
          >
            From PDF
          </button>
        </div>

        {!result && (
          <>
            {mode === 'url' && (
              <form onSubmit={handleUrlSubmit}>
                <label className="form-label">Article or Google Doc URL</label>
                <input
                  className="form-input"
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  placeholder="https://... or docs.google.com/document/..."
                  disabled={loading}
                  autoFocus
                />
                <p className="form-hint">
                  Paste any article link or a Google Doc link (must be publicly viewable).
                  Chapel will extract the title, author, date, ideas, and quotes — without storing the full text.
                </p>
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                  <button type="submit" className="btn btn-primary" disabled={loading || !url.trim()}>
                    {loading ? progress || 'Extracting...' : 'Extract article'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'pdf' && (
              <div>
                <label className="form-label">Upload PDF</label>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                <div
                  className={`artwork-drop-zone ${dragging ? 'drag-active' : ''}`}
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                >
                  {loading
                    ? (progress || 'Processing...')
                    : dragging ? 'Drop PDF here' : 'Choose PDF or drop it here'}
                </div>
                <p className="form-hint">
                  Chapel reads the PDF text, extracts the title, author, and ideas, and stores only the
                  metadata — never the PDF itself.
                </p>
              </div>
            )}

            {error && <div className="error-msg" style={{ marginTop: '1rem' }}>{error}</div>}
          </>
        )}

        {/* Result preview */}
        {result && (
          <div style={{ marginTop: '1rem' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
              Lit ◈ Article
            </div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 400, marginBottom: '0.3rem', lineHeight: 1.3 }}>{result.title}</h2>
            {result.author && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: '0.25rem' }}>
                {result.author}
              </div>
            )}
            {result.sourceSiteName && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                {result.sourceSiteName}{result.publishedDate ? ` · ${result.publishedDate}` : ''}
              </div>
            )}
            {result.byMe && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--gold)', fontStyle: 'italic', marginTop: '0.3rem' }}>
                ✎ Written by you
              </div>
            )}
            {result.summary && (
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.95rem', fontStyle: 'italic', color: 'var(--text-dim)', lineHeight: 1.5, borderLeft: '2px solid var(--gold-dim)', paddingLeft: '0.8rem', marginTop: '0.85rem' }}>
                {result.summary}
              </div>
            )}
            {(result.ideas || []).length > 0 && (
              <div style={{ marginTop: '1rem' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.35rem' }}>Ideas</div>
                <div className="tags">
                  {result.ideas.map(i => <span key={i} className="tag idea-tag">{i}</span>)}
                </div>
              </div>
            )}
            {(result.quotes || []).length > 0 && (
              <div style={{ marginTop: '1rem' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.4rem' }}>Quotes</div>
                {result.quotes.map((q, i) => (
                  <blockquote key={i} style={{ fontFamily: 'var(--font-serif)', fontSize: '0.9rem', fontStyle: 'italic', color: 'var(--text)', borderLeft: '2px solid var(--gold)', paddingLeft: '0.8rem', margin: '0.5rem 0', lineHeight: 1.45 }}>
                    {q}
                  </blockquote>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
              <Link to={`/node/${result.id}`} className="btn btn-primary">Open →</Link>
              <button className="btn btn-ghost" onClick={reset}>Add another</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
