import React, { useState, useEffect } from 'react';

const ADMIN_KEY = import.meta.env.VITE_ADMIN_KEY || '';

export default function Admin() {
  const [key, setKey] = useState(ADMIN_KEY);
  const [authed, setAuthed] = useState(!!ADMIN_KEY);
  const [vizs, setVizs] = useState([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  async function loadVizs() {
    setLoading(true);
    try {
      const r = await fetch('/api/visualizations', { headers: { 'x-admin-key': key } });
      const { visualizations } = await r.json();
      setVizs(visualizations || []);
    } finally { setLoading(false); }
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const r = await fetch('/api/visualizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({ title: title || undefined, description: description || undefined }),
      });
      const data = await r.json();
      if (data.visualization) { setTitle(''); setDescription(''); loadVizs(); }
      else alert('Error: ' + (data.error || 'unknown'));
    } finally { setCreating(false); }
  }

  if (!authed) {
    return (
      <div className="page" style={{ maxWidth: 400 }}>
        <h1 className="page-title">Chapel — Admin</h1>
        <div className="form-section" style={{ marginTop: '1.5rem' }}>
          <label className="form-label">Admin Key</label>
          <input className="form-input" type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="Enter admin key" />
        </div>
        <button className="btn btn-primary" onClick={() => { setAuthed(true); loadVizs(); }}>Continue</button>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Today's Window</h1>
        <p className="page-subtitle">Open a window into the constellation</p>
      </div>

      <div style={{ maxWidth: 640 }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem', fontWeight: 400, color: 'var(--text-dim)' }}>Open today's window</h2>
        <form onSubmit={handleCreate}>
          <div className="form-section">
            <label className="form-label">Title <span className="date-optional">optional — Claude will name it if blank</span></label>
            <input className="form-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. The Weight of Blue" />
          </div>
          <div className="form-section">
            <label className="form-label">What light are we casting today?</label>
            <textarea className="form-input" rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Dutch masters, grief, 1947, use of white…" style={{ resize: 'vertical' }} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Opening…' : 'Open the window'}
          </button>
        </form>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 400, color: 'var(--text-dim)' }}>Past windows</h2>
          <button className="btn btn-ghost" onClick={loadVizs}>Refresh</button>
        </div>

        {loading && <div className="loading">loading…</div>}
        {vizs.map(v => (
          <div key={v.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '0.8rem 1rem', marginBottom: '0.5rem' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)' }}>{v.date} {v.isActive && '· open today'}</div>
            <div style={{ marginTop: '0.2rem' }}>{v.title}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
