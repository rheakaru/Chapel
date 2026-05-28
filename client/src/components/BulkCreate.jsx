import React, { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { autocomplete, fetchMetadata, bulkCreateNodes, importCsvNodes, bulkCreateArtworks, fetchLinkMeta } from '../api.js';
import * as XLSX from 'xlsx';
import FormatHelp from './FormatHelp.jsx';

const TYPES = [
  { value: 'book',  label: '📖 Books' },
  { value: 'poem',  label: '✦ Poems' },
  { value: 'song',  label: '♪ Songs' },
  { value: 'movie', label: '◻ Movies' },
  { value: 'tv',    label: '▣ TV Shows' },
  { value: 'quote', label: '❝ Quotes' },
  { value: 'artwork', label: '🖼 Artworks' },
];

const EMPTY_ROW = () => ({ title: '', dateAdded: '', status: 'idle', meta: null });

// ─── CSV parser ──────────────────────────────────────────────────────────────

function parseCSV(text) {
  const rows = [];
  let current = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        current.push(field);
        field = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        current.push(field);
        field = '';
        if (current.length > 1) rows.push(current);
        current = [];
        if (ch === '\r') i++;
      } else {
        field += ch;
      }
    }
  }
  current.push(field);
  if (current.length > 1) rows.push(current);
  return rows;
}

// ─── Extract iPhone photo caption from EXIF/XMP via ExifReader ───────────────

async function extractPhotoCaption(file) {
  try {
    const ExifReader = (await import('exifreader')).default;
    const buffer = await file.arrayBuffer();
    const tags = ExifReader.load(buffer, { expanded: true });

    // Try multiple places where iPhone stores captions:
    // 1. XMP dc:description
    const xmpDesc = tags.xmp?.Description?.description || tags.xmp?.Description?.value;
    if (xmpDesc) return xmpDesc;

    // 2. EXIF ImageDescription (binary TIFF IFD)
    const exifDesc = tags.exif?.ImageDescription?.description || tags.exif?.ImageDescription?.value;
    if (exifDesc && exifDesc.length > 1) return exifDesc;

    // 3. IPTC Caption
    const iptcCaption = tags.iptc?.Caption?.description || tags.iptc?.['Caption/Abstract']?.description;
    if (iptcCaption) return iptcCaption;

    // 4. EXIF UserComment
    const userComment = tags.exif?.UserComment?.description || tags.exif?.UserComment?.value;
    if (userComment && userComment.length > 1 && !userComment.startsWith('ASCII')) return userComment;

    return '';
  } catch (_) {
    return '';
  }
}

function isHeic(file) {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  const heicByName = name.endsWith('.heic') || name.endsWith('.heif');
  const heicByType = type === 'image/heic' || type === 'image/heif';
  const unknownType = !type || type === 'application/octet-stream';
  return heicByType || heicByName || (unknownType && heicByName);
}

// Decode HEIC to JPEG data URL using heic-decode (WASM) + canvas
async function decodeHeicToJpeg(file) {
  const decode = (await import('heic-decode')).default;
  const arrayBuffer = await file.arrayBuffer();
  const buffer = new Uint8Array(arrayBuffer);
  const { width, height, data } = await decode({ buffer });

  // data is Uint8Array of RGBA pixels — draw to canvas
  const maxDim = 1600;
  let w = width, h = height;
  const canvas = document.createElement('canvas');

  if (w > maxDim || h > maxDim) {
    // Resize: first draw full size, then scale down
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = width;
    tmpCanvas.height = height;
    const tmpCtx = tmpCanvas.getContext('2d');
    const imageData = new ImageData(new Uint8ClampedArray(data.buffer), width, height);
    tmpCtx.putImageData(imageData, 0, 0);

    if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
    else { w = Math.round(w * maxDim / h); h = maxDim; }
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(tmpCanvas, 0, 0, w, h);
  } else {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imageData = new ImageData(new Uint8ClampedArray(data.buffer), width, height);
    ctx.putImageData(imageData, 0, 0);
  }

  return canvas.toDataURL('image/jpeg', 0.85);
}

// Convert file to a displayable JPEG data URL
async function readFileAsDataUrl(file) {
  if (isHeic(file)) {
    try {
      return await decodeHeicToJpeg(file);
    } catch (err) {
      console.error('HEIC decode failed:', err);
      return null;
    }
  }

  // Non-HEIC: use canvas for resize + JPEG conversion
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let w = img.naturalWidth, h = img.naturalHeight;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    img.src = url;
  });
}

// ─── Artwork bulk upload component ──────────────────────────────────────────

function ArtworkBulkUpload({ onDone }) {
  const navigate = useNavigate();
  // Step 1: pick photos, Step 2: group them, Step 3: saving
  const [step, setStep] = useState('pick'); // 'pick' | 'group' | 'saving'
  const [photos, setPhotos] = useState([]); // [{ id, file, dataUrl, caption }]
  const [groups, setGroups] = useState([]); // [{ photoIds: [], notes: '' }]
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [editingNotesIdx, setEditingNotesIdx] = useState(null);
  const fileRef = useRef(null);
  const idCounter = useRef(0);

  async function processFiles(files) {
    if (!files.length) return;
    const imageFiles = files.filter(f => {
      const name = (f.name || '').toLowerCase();
      const type = (f.type || '').toLowerCase();
      return type.startsWith('image/')
        || name.endsWith('.heic') || name.endsWith('.heif')
        || name.endsWith('.jpg') || name.endsWith('.jpeg')
        || name.endsWith('.png') || name.endsWith('.webp');
    });
    if (!imageFiles.length) return;

    const newPhotos = [];
    for (const file of imageFiles) {
      const heic = isHeic(file);
      setProgress(`${heic ? 'Converting' : 'Reading'} ${newPhotos.length + 1} of ${imageFiles.length}...`);
      // Extract caption from original file bytes first
      const caption = await extractPhotoCaption(file);
      // Decode to displayable JPEG (WASM decode for HEIC, canvas for others)
      const dataUrl = await readFileAsDataUrl(file);
      if (!dataUrl) { setProgress(`Skipped ${file.name} (could not decode)`); continue; }
      const id = ++idCounter.current;
      newPhotos.push({ id, file, dataUrl, caption, uploadMime: 'image/jpeg' });
    }

    setPhotos(prev => [...prev, ...newPhotos]);
    setProgress('');
  }

  async function handleFilesSelected(e) {
    await processFiles(Array.from(e.target.files || []));
    if (fileRef.current) fileRef.current.value = '';
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    processFiles(files);
  }

  function handleDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }

  function handleDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }

  function removePhoto(id) {
    setPhotos(prev => prev.filter(p => p.id !== id));
  }

  function goToGroupStep() {
    // Initialize: each photo as its own group
    setGroups(photos.map(p => ({ photoIds: [p.id], notes: p.caption || '' })));
    setStep('group');
  }

  function mergeGroups(targetIdx, sourceIdx) {
    setGroups(prev => {
      const next = [...prev];
      const source = next[sourceIdx];
      next[targetIdx] = {
        photoIds: [...next[targetIdx].photoIds, ...source.photoIds],
        notes: [next[targetIdx].notes, source.notes].filter(Boolean).join('\n'),
      };
      next.splice(sourceIdx, 1);
      return next;
    });
  }

  function ungroupPhoto(groupIdx, photoId) {
    setGroups(prev => {
      const next = [...prev];
      const group = next[groupIdx];
      if (group.photoIds.length <= 1) return prev; // can't ungroup single photo
      next[groupIdx] = { ...group, photoIds: group.photoIds.filter(id => id !== photoId) };
      const photo = photos.find(p => p.id === photoId);
      next.push({ photoIds: [photoId], notes: photo?.caption || '' });
      return next;
    });
  }

  function updateGroupNotes(idx, notes) {
    setGroups(prev => prev.map((g, i) => i === idx ? { ...g, notes } : g));
  }

  function removeGroup(idx) {
    setGroups(prev => prev.filter((_, i) => i !== idx));
  }

  async function handleSave() {
    setSaving(true);
    setStep('saving');

    try {
      // Build payload: each group becomes a node with one or more images
      // Build all payloads
      const allPayload = await Promise.all(groups.map(async (group) => {
        const images = await Promise.all(group.photoIds.map(async (pid) => {
          const photo = photos.find(p => p.id === pid);
          if (!photo?.dataUrl) return null;
          const base64 = photo.dataUrl.split(',')[1];
          const mimeType = photo.uploadMime || photo.file.type || 'image/jpeg';
          return { base64, mimeType };
        }));
        return {
          images: images.filter(Boolean),
          notes: group.notes || '',
        };
      }));

      // Upload in chunks of 5 to stay under body size limits
      const CHUNK = 5;
      let totalCreated = 0;
      for (let i = 0; i < allPayload.length; i += CHUNK) {
        const chunk = allPayload.slice(i, i + CHUNK);
        setProgress(`Uploading ${i + 1}-${Math.min(i + CHUNK, allPayload.length)} of ${allPayload.length}...`);
        const { count } = await bulkCreateArtworks({ groups: chunk });
        totalCreated += count;
      }

      onDone(totalCreated);
    } catch (err) {
      alert('Upload failed: ' + err.message);
      setStep('group');
    } finally {
      setSaving(false);
      setProgress('');
    }
  }

  const photoById = Object.fromEntries(photos.map(p => [p.id, p]));

  // ─── Pick step ──────────────────────────────────────────────────────────

  if (step === 'pick') {
    return (
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
            Select photos or drag & drop from Finder
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesSelected}
            style={{ display: 'none' }}
          />
          <div
            className={`artwork-drop-zone ${dragging ? 'drag-active' : ''}`}
            onClick={() => fileRef.current?.click()}
          >
            {dragging
              ? 'Drop images here'
              : photos.length > 0 ? '+ Add more photos' : 'Choose photos or drop them here'
            }
          </div>
          {progress && (
            <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', marginTop: '0.5rem' }}>{progress}</div>
          )}
        </div>

        {photos.length > 0 && (
          <>
            <div className="artwork-photo-grid">
              {photos.map(photo => (
                <div key={photo.id} className="artwork-photo-thumb">
                  <img src={photo.dataUrl} alt="" />
                  <button type="button" className="artwork-photo-remove" onClick={() => removePhoto(photo.id)}>x</button>
                  {photo.caption && (
                    <div className="artwork-photo-caption" title={photo.caption}>
                      {photo.caption.length > 40 ? photo.caption.slice(0, 40) + '...' : photo.caption}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem', alignItems: 'center' }}>
              <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
                + Add more
              </button>
              <button type="button" className="btn btn-primary" onClick={goToGroupStep}>
                Next: group & upload ({photos.length} photo{photos.length !== 1 ? 's' : ''})
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>
            </div>
            {photos.some(p => p.caption) && photos.some(p => !p.caption) && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: '0.5rem', fontStyle: 'italic' }}>
                Some photo captions couldn't be read. iPhone only embeds captions in the file if they were added before exporting. You can add notes manually in the next step.
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ─── Saving step ────────────────────────────────────────────────────────

  if (step === 'saving') {
    return (
      <div style={{ textAlign: 'center', padding: '3rem' }}>
        <div style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>Uploading artworks...</div>
        <div style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>{progress}</div>
      </div>
    );
  }

  // ─── Group step ─────────────────────────────────────────────────────────

  function toggleSelect(gi, pid) {
    const key = `${gi}:${pid}`;
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function groupSelected() {
    if (selected.size < 2) return;
    const entries = [...selected].map(k => { const [g, p] = k.split(':'); return { gi: Number(g), pid: Number(p) }; });

    // Collect all photo IDs and notes from selected groups
    const photoIds = [];
    const notesParts = [];
    const groupIndicesToRemove = new Set();

    for (const { gi, pid } of entries) {
      const group = groups[gi];
      if (!group) continue;
      if (group.photoIds.length === 1) {
        // Whole group selected — take everything
        photoIds.push(pid);
        if (group.notes) notesParts.push(group.notes);
        groupIndicesToRemove.add(gi);
      } else {
        // Part of a multi-photo group — extract just this photo
        photoIds.push(pid);
        const photo = photoById[pid];
        if (photo?.caption) notesParts.push(photo.caption);
      }
    }

    // Remove extracted photos from their original groups, remove empty groups
    setGroups(prev => {
      let next = prev.map((g, i) => {
        if (groupIndicesToRemove.has(i)) return null; // will be removed
        const remaining = g.photoIds.filter(pid => !entries.some(e => e.gi === i && e.pid === pid));
        if (remaining.length === 0) return null;
        return { ...g, photoIds: remaining };
      }).filter(Boolean);
      // Add the new merged group
      next.push({ photoIds: [...new Set(photoIds)], notes: notesParts.join('\n') });
      return next;
    });
    setSelected(new Set());
  }

  return (
    <div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
        Group photos into nodes
      </div>
      <div style={{ color: 'var(--text-dim)', fontSize: '0.8rem', marginBottom: '1rem', fontStyle: 'italic' }}>
        Click photos to select, then "Group selected". Or drag a photo onto another group.
      </div>

      {selected.size >= 2 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <button type="button" className="btn btn-primary" onClick={groupSelected} style={{ fontSize: '0.8rem' }}>
            Group {selected.size} selected photos
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set())} style={{ fontSize: '0.8rem', marginLeft: '0.5rem' }}>
            Clear selection
          </button>
        </div>
      )}

      <div className="artwork-group-grid">
        {groups.map((group, gi) => {
          const isMulti = group.photoIds.length > 1;
          return (
            <div
              key={gi}
              className={`artwork-group-card ${isMulti ? 'multi' : ''}`}
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
              onDragLeave={(e) => { e.currentTarget.classList.remove('drag-over'); }}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove('drag-over');
                const sourceIdx = parseInt(e.dataTransfer.getData('groupIdx'));
                if (!isNaN(sourceIdx) && sourceIdx !== gi) mergeGroups(gi, sourceIdx > gi ? sourceIdx : sourceIdx);
              }}
            >
              {/* Photos */}
              <div className="artwork-group-card-photos">
                {group.photoIds.map(pid => {
                  const photo = photoById[pid];
                  if (!photo) return null;
                  const selKey = `${gi}:${pid}`;
                  const isSel = selected.has(selKey);
                  return (
                    <div key={pid}
                      className={`artwork-group-card-img ${isSel ? 'selected' : ''}`}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('groupIdx', String(gi))}
                      onClick={() => toggleSelect(gi, pid)}
                    >
                      <img src={photo.dataUrl} alt="" />
                      {isSel && <div className="artwork-sel-badge">✓</div>}
                      {isMulti && (
                        <button type="button" className="artwork-ungroup-btn"
                          onClick={(e) => { e.stopPropagation(); ungroupPhoto(gi, pid); }} title="Separate">
                          −
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Notes + controls */}
              <div className="artwork-group-card-footer">
                {editingNotesIdx === gi ? (
                  <textarea
                    className="form-input"
                    rows={2}
                    value={group.notes}
                    onChange={e => updateGroupNotes(gi, e.target.value)}
                    onBlur={() => setEditingNotesIdx(null)}
                    autoFocus
                    placeholder="Notes..."
                    style={{ fontSize: '0.7rem', resize: 'vertical', padding: '0.3rem' }}
                  />
                ) : (
                  <div
                    className="artwork-group-card-notes"
                    onClick={() => setEditingNotesIdx(gi)}
                    title={group.notes || 'Click to add notes'}
                  >
                    {group.notes
                      ? (group.notes.length > 50 ? group.notes.slice(0, 50) + '...' : group.notes)
                      : <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>+ notes</span>
                    }
                  </div>
                )}
                <button type="button" className="artwork-group-card-remove"
                  onClick={() => removeGroup(gi)} title="Remove">×</button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn btn-ghost" onClick={() => { setStep('pick'); setSelected(new Set()); }}>Back</button>
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving || groups.length === 0}>
          {saving ? 'Uploading...' : `Upload ${groups.length} artwork${groups.length !== 1 ? 's' : ''}`}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>
      </div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '0.5rem', fontStyle: 'italic' }}>
        Images are uploaded without AI identification. Use "Fetch all details" on the library page or "Identify artwork" on each artwork's page to run identification later.
      </div>
    </div>
  );
}

// ─── Quote bulk upload component ────────────────────────────────────────────

function QuoteBulkUpload({ onDone }) {
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [result, setResult] = useState(null);
  const [showFormatHelp, setShowFormatHelp] = useState(null);
  const fileRef = useRef(null);

  function isUrl(str) {
    if (!str) return false;
    const s = str.trim();
    return s.startsWith('http://') || s.startsWith('https://');
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

    // Skip header if first row looks like a header
    const startIdx = (rows[0] && typeof rows[0][0] === 'string' &&
      rows[0][0].toLowerCase().includes('quote')) ? 1 : 0;

    const parsed = rows.slice(startIdx)
      .filter(row => row[0] && String(row[0]).trim())
      .map(row => {
        const text = String(row[0]).trim();
        const rawSource = row[1] ? String(row[1]).trim() : '';
        const sourceUrl = isUrl(rawSource) ? rawSource : null;
        const source = !isUrl(rawSource) ? rawSource : null;
        return { text, source, sourceUrl, linkMeta: null };
      });

    setQuotes(parsed);

    // Fetch link metadata for URLs in parallel (best effort)
    if (parsed.some(q => q.sourceUrl)) {
      setLoadingMeta(true);
      const updated = await Promise.all(parsed.map(async (q) => {
        if (!q.sourceUrl) return q;
        try {
          const meta = await fetchLinkMeta(q.sourceUrl);
          return { ...q, linkMeta: meta };
        } catch (_) {
          return q;
        }
      }));
      setQuotes(updated);
      setLoadingMeta(false);
    }

    if (fileRef.current) fileRef.current.value = '';
  }

  function updateQuote(idx, key, val) {
    setQuotes(prev => prev.map((q, i) => i === idx ? { ...q, [key]: val } : q));
  }

  function removeQuote(idx) {
    setQuotes(prev => prev.filter((_, i) => i !== idx));
  }

  async function handleSave() {
    if (!quotes.length) return;
    setSaving(true);
    try {
      const items = quotes.map(q => ({
        title: q.text,
        source: q.linkMeta?.title || q.source || null,
        sourceUrl: q.sourceUrl || null,
        sourceTitle: q.linkMeta?.title || null,
        sourceDomain: q.linkMeta?.domain || null,
        sourceFavicon: q.linkMeta?.favicon || null,
      }));
      const res = await importCsvNodes({ type: 'quote', items });
      setResult(res);
      onDone(res.created);
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  // Manual rows for typing quotes directly
  const [manualRows, setManualRows] = useState(() => Array.from({ length: 3 }, () => ({ text: '', source: '' })));

  function addManualRows(n = 3) {
    setManualRows(r => [...r, ...Array.from({ length: n }, () => ({ text: '', source: '' }))]);
  }

  function updateManualRow(i, key, val) {
    setManualRows(r => r.map((row, idx) => idx === i ? { ...row, [key]: val } : row));
  }

  function removeManualRow(i) {
    setManualRows(r => r.filter((_, idx) => idx !== i));
  }

  async function handleSaveManual() {
    const filled = manualRows.filter(r => r.text.trim());
    if (!filled.length) return;
    setSaving(true);
    try {
      const items = filled.map(r => {
        const sourceUrl = isUrl(r.source) ? r.source.trim() : null;
        return {
          title: r.text.trim(),
          source: !sourceUrl ? (r.source.trim() || null) : null,
          sourceUrl,
        };
      });
      const res = await importCsvNodes({ type: 'quote', items });
      setResult(res);
      onDone(res.created);
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem' }}>
        <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Quotes imported.</div>
        <div style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
          {result.created} added &middot; {result.skipped} already existed
        </div>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', marginTop: '1.5rem' }}>
          <button className="btn btn-primary" onClick={() => navigate('/library')}>View Library</button>
          <button className="btn btn-ghost" onClick={() => { setResult(null); setQuotes([]); setManualRows(Array.from({ length: 3 }, () => ({ text: '', source: '' }))); }}>Add More</button>
        </div>
      </div>
    );
  }

  // If we have file-imported quotes, show those
  if (quotes.length > 0) {
    return (
      <div>
        {loadingMeta && (
          <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', marginBottom: '1rem' }}>
            Fetching link previews...
          </div>
        )}

        <div className="quote-import-list">
          {quotes.map((q, i) => (
            <div key={i} className="quote-import-item">
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'start' }}>
                <div style={{ flex: 1 }}>
                  <div className="quote-import-text">{q.text}</div>
                  {q.sourceUrl && q.linkMeta ? (
                    <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-chip">
                      {q.linkMeta.favicon && <img src={q.linkMeta.favicon} alt="" className="source-chip-icon" />}
                      <span className="source-chip-title">{q.linkMeta.title || q.linkMeta.domain}</span>
                      <span className="source-chip-domain">{q.linkMeta.domain}</span>
                    </a>
                  ) : q.sourceUrl ? (
                    <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-chip">
                      <span className="source-chip-title">{q.sourceUrl}</span>
                    </a>
                  ) : q.source ? (
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.3rem' }}>
                      {q.source}
                    </div>
                  ) : null}
                </div>
                <button type="button" onClick={() => removeQuote(i)}
                  style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '0.2rem 0.4rem', flexShrink: 0 }}>x</button>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Importing...' : `Import ${quotes.length} quote${quotes.length !== 1 ? 's' : ''}`}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setQuotes([])}>Back</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>
        </div>
      </div>
    );
  }

  // Default: manual entry + file upload option
  const filledManual = manualRows.filter(r => r.text.trim()).length;

  return (
    <div>
      {/* Manual quote entry table */}
      <div style={{ overflowX: 'auto' }}>
        <table className="bulk-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Quote</th>
              <th style={{ width: 220 }}>Source / link <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontWeight: 400 }}>optional</span></th>
              <th style={{ width: 36 }}></th>
            </tr>
          </thead>
          <tbody>
            {manualRows.map((row, i) => (
              <tr key={i}>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', width: 24, textAlign: 'center' }}>
                  {i + 1}
                </td>
                <td>
                  <textarea
                    className="form-input"
                    value={row.text}
                    onChange={e => updateManualRow(i, 'text', e.target.value)}
                    placeholder="The words..."
                    rows={2}
                    style={{ fontSize: '0.9rem', resize: 'vertical' }}
                  />
                </td>
                <td>
                  <input
                    className="form-input"
                    value={row.source}
                    onChange={e => updateManualRow(i, 'source', e.target.value)}
                    placeholder="Author, book, or URL..."
                  />
                </td>
                <td>
                  <button type="button" onClick={() => removeManualRow(i)}
                    style={{ color: 'var(--text-muted)', fontSize: '1rem', padding: '0.2rem 0.4rem' }}>x</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn btn-ghost" onClick={() => addManualRows(3)}>+ 3 rows</button>
        <button type="button" className="btn btn-primary" onClick={handleSaveManual} disabled={saving || filledManual === 0}>
          {saving ? 'Saving...' : `Save ${filledManual} quote${filledManual !== 1 ? 's' : ''}`}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>or</span>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileSelected} style={{ display: 'none' }} />
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}
            disabled={saving} style={{ fontSize: '0.85rem' }}>
            Import spreadsheet
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setShowFormatHelp('quotes')}
            style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }} title="Show expected format">?</button>
        </div>
      </div>
      {showFormatHelp && <FormatHelp format={showFormatHelp} onClose={() => setShowFormatHelp(null)} />}
    </div>
  );
}

// ─── Main BulkCreate component ──────────────────────────────────────────────

export default function BulkCreate() {
  const navigate = useNavigate();
  const [type, setType] = useState('book');
  const [rows, setRows] = useState(() => Array.from({ length: 5 }, EMPTY_ROW));
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [csvResult, setCsvResult] = useState(null);
  const [showFormatHelp, setShowFormatHelp] = useState(null); // 'books' | 'quotes' | 'artworks' | null
  const pasteRef = useRef(null);
  const csvRef = useRef(null);

  function addRows(n = 5) {
    setRows(r => [...r, ...Array.from({ length: n }, EMPTY_ROW)]);
  }

  function updateRow(i, key, val) {
    setRows(r => r.map((row, idx) => idx === i ? { ...row, [key]: val } : row));
  }

  function removeRow(i) {
    setRows(r => r.filter((_, idx) => idx !== i));
  }

  function handlePaste(e) {
    const text = e.clipboardData?.getData('text') || pasteRef.current?.value || '';
    if (!text.includes('\n')) return;
    e.preventDefault();
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    setRows(r => {
      const updated = [...r];
      lines.forEach((line, i) => {
        if (updated[i]) updated[i] = { ...updated[i], title: line };
        else updated.push({ ...EMPTY_ROW(), title: line });
      });
      return updated;
    });
  }

  async function handlePasteText() {
    const text = pasteRef.current?.value || '';
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return;
    const newRows = lines.map(title => ({ ...EMPTY_ROW(), title }));
    setRows(r => {
      const filled = r.filter(row => row.title.trim());
      return [...filled, ...newRows];
    });
    pasteRef.current.value = '';
  }

  async function handleCsvUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setCsvResult(null);

    try {
      const text = await file.text();
      const parsed = parseCSV(text);
      if (parsed.length < 2) {
        alert('CSV appears empty or invalid.');
        setSaving(false);
        return;
      }

      const headers = parsed[0].map(h => h.trim().toLowerCase());
      const titleIdx = headers.indexOf('title');
      const authorIdx = headers.indexOf('author');
      const tagsIdx = 6;
      const coverIdx = 2;
      const yearIdx = headers.indexOf('year of publication');

      if (titleIdx === -1) {
        alert('CSV must have a "Title" column.');
        setSaving(false);
        return;
      }

      const items = parsed.slice(1).map(row => ({
        title: (row[titleIdx] || '').trim(),
        author: authorIdx !== -1 ? (row[authorIdx] || '').trim() : null,
        notes: (row[tagsIdx] || '').trim() || null,
        coverUrl: (row[coverIdx] || '').trim().startsWith('http') ? row[coverIdx].trim() : null,
        year: yearIdx !== -1 && row[yearIdx] ? parseInt(row[yearIdx]) || null : null,
      })).filter(item => item.title);

      const result = await importCsvNodes({ type: 'book', items });
      setCsvResult(result);
      setDone(true);
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setSaving(false);
      if (csvRef.current) csvRef.current.value = '';
    }
  }

  async function handleSave() {
    const filled = rows.filter(r => r.title.trim());
    if (!filled.length) return;
    setSaving(true);

    const items = await Promise.all(filled.map(async (row) => {
      let meta = row.meta || { title: row.title };
      if (!row.meta && ['book','movie','tv','song'].includes(type)) {
        try {
          const { results } = await autocomplete(type, row.title);
          if (results[0]) {
            const { meta: m } = await fetchMetadata(type, results[0].id);
            meta = m || meta;
          }
        } catch (_) {}
      }
      return {
        metadata: { ...meta, title: meta.title || row.title },
        dateAdded: row.dateAdded || null,
      };
    }));

    try {
      const { count } = await bulkCreateNodes({ type, items });
      setSavedCount(count);
      setDone(true);
    } catch (err) {
      alert('Save failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  // ─── Done screen ──────────────────────────────────────────────────────────

  if (done) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem' }}>
        {csvResult ? (
          <>
            <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>
              CSV import complete.
            </div>
            <div style={{ color: 'var(--text-dim)', marginBottom: '0.5rem', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
              {csvResult.created} added &middot; {csvResult.updatedReviews} reviews updated &middot; {csvResult.skipped} already existed
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic', marginBottom: '1rem' }}>
              Click on any book to fetch full details (cover, genres, etc.)
            </div>
          </>
        ) : (
          <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Added {savedCount} {type}s to Chapel.</div>
        )}
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', marginTop: '1.5rem' }}>
          <button className="btn btn-primary" onClick={() => navigate('/library')}>View Library</button>
          <button className="btn btn-ghost" onClick={() => { setDone(false); setCsvResult(null); setRows(Array.from({ length: 5 }, EMPTY_ROW)); }}>Add More</button>
        </div>
      </div>
    );
  }

  // ─── Artwork mode: photo upload flow ──────────────────────────────────────

  if (type === 'artwork') {
    return (
      <div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          <div>
            <label className="form-label">Category</label>
            <select className="form-input form-select" value={type} onChange={e => setType(e.target.value)} style={{ minWidth: 160 }}>
              {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <ArtworkBulkUpload onDone={(count) => { setSavedCount(count); setDone(true); }} />
      </div>
    );
  }

  // ─── Quote mode: spreadsheet upload flow ───────────────────────────────────

  if (type === 'quote') {
    return (
      <div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          <div>
            <label className="form-label">Category</label>
            <select className="form-input form-select" value={type} onChange={e => setType(e.target.value)} style={{ minWidth: 160 }}>
              {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <QuoteBulkUpload onDone={(count) => { setSavedCount(count); setDone(true); }} />
      </div>
    );
  }

  // ─── Default mode: title table ────────────────────────────────────────────

  return (
    <div>
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div>
          <label className="form-label">Category</label>
          <select className="form-input form-select" value={type} onChange={e => setType(e.target.value)} style={{ minWidth: 160 }}>
            {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <label className="form-label">Paste a list <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>one title per line</span></label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <textarea
              ref={pasteRef}
              className="form-input"
              rows={2}
              placeholder="Paste titles here, one per line..."
              style={{ flex: 1, resize: 'vertical' }}
            />
            <button type="button" className="btn btn-ghost" onClick={handlePasteText} style={{ alignSelf: 'flex-end' }}>
              Import
            </button>
          </div>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="bulk-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Title</th>
              <th style={{ width: 160 }}>Date <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontWeight: 400 }}>optional</span></th>
              <th style={{ width: 36 }}></th>
            </tr>
          </thead>
          <tbody onPaste={handlePaste}>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="bulk-row-status" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>
                  {i + 1}
                </td>
                <td>
                  <input
                    className="form-input"
                    value={row.title}
                    onChange={e => updateRow(i, 'title', e.target.value)}
                    placeholder="Title..."
                  />
                </td>
                <td>
                  <input
                    type="date"
                    className="form-input"
                    value={row.dateAdded}
                    onChange={e => updateRow(i, 'dateAdded', e.target.value)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    style={{ color: 'var(--text-muted)', fontSize: '1rem', padding: '0.2rem 0.4rem' }}
                    onClick={() => removeRow(i)}
                    title="Remove row"
                  >x</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn btn-ghost" onClick={() => addRows(5)}>+ 5 rows</button>
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : `Save ${rows.filter(r => r.title.trim()).length} items`}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/library')}>Cancel</button>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>or</span>
          <input
            ref={csvRef}
            type="file"
            accept=".csv"
            onChange={handleCsvUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => csvRef.current?.click()}
            disabled={saving}
            style={{ fontSize: '0.85rem' }}
          >
            {saving ? 'Importing...' : 'Import CSV'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowFormatHelp('books')}
            style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}
            title="Show expected CSV format"
          >?</button>
        </div>
      </div>
      {showFormatHelp && <FormatHelp format={showFormatHelp} onClose={() => setShowFormatHelp(null)} />}
    </div>
  );
}

