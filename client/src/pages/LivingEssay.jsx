import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useEditor, EditorContent, ReactRenderer } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import LinkExt from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Mention from '@tiptap/extension-mention';
import useAuth from '../useAuth.js';
import {
  getNodes, getNode, getEssays, getEssay, saveEssay, deleteEssay,
} from '../api.js';

const TYPE_ICONS = {
  artwork: '🖼', book: '📖', poem: '✦', article: '◈',
  song: '♪', movie: '◻', tv: '▣', quote: '❝',
};

// ─── Build TipTap mention suggestion config (plain DOM, no React rendering) ─

function buildSuggestion(nodesRef, tagsRef, triggerChar) {
  return {
    char: triggerChar,
    items: ({ query }) => {
      const q = query.toLowerCase();
      const allNodes = nodesRef?.current || [];
      const allTags = tagsRef?.current || [];
      if (triggerChar === '@') {
        return allNodes
          .filter(n => {
            const hay = [n.title, n.author, n.artist, n.director, n.creator]
              .filter(Boolean).join(' ').toLowerCase();
            return hay.includes(q);
          })
          .slice(0, 8)
          .map(n => ({
            id: n.id,
            label: n.title,
            type: n.type,
            sub: n.author || n.artist || n.director || n.creator || null,
          }));
      } else {
        return allTags
          .filter(t => t.toLowerCase().includes(q))
          .slice(0, 8)
          .map(t => ({ id: `tag:${t}`, label: t, type: 'tag', sub: null }));
      }
    },
    render: () => {
      let popup;
      let selectedIndex = 0;

      function renderList(items, command) {
        if (!popup) return;
        popup.innerHTML = '';
        if (items.length === 0) { popup.style.display = 'none'; return; }
        popup.style.display = 'block';
        const list = document.createElement('div');
        list.className = 'essay-suggestion-list';
        items.forEach((item, i) => {
          const btn = document.createElement('button');
          btn.className = `essay-suggestion-item ${i === selectedIndex ? 'selected' : ''}`;
          btn.innerHTML = `<span style="margin-right:0.4rem">${TYPE_ICONS[item.type] || '○'}</span><span class="essay-suggestion-title">${item.label}</span>${item.sub ? `<span class="essay-suggestion-sub">${item.sub}</span>` : ''}`;
          btn.onclick = () => command(item);
          list.appendChild(btn);
        });
        popup.appendChild(list);
      }

      return {
        onStart: (props) => {
          popup = document.createElement('div');
          popup.style.position = 'fixed';
          popup.style.zIndex = '100';
          const rect = props.clientRect?.();
          if (rect) {
            popup.style.left = `${rect.left}px`;
            popup.style.top = `${rect.bottom + 4}px`;
          }
          document.body.appendChild(popup);
          selectedIndex = 0;
          renderList(props.items, props.command);
        },
        onUpdate: (props) => {
          const rect = props.clientRect?.();
          if (rect && popup) {
            popup.style.left = `${rect.left}px`;
            popup.style.top = `${rect.bottom + 4}px`;
          }
          renderList(props.items, props.command);
        },
        onKeyDown: (props) => {
          if (props.event.key === 'ArrowUp') {
            selectedIndex = (selectedIndex + props.items?.length - 1) % (props.items?.length || 1);
            renderList(props.items, props.command);
            return true;
          }
          if (props.event.key === 'ArrowDown') {
            selectedIndex = (selectedIndex + 1) % (props.items?.length || 1);
            renderList(props.items, props.command);
            return true;
          }
          if (props.event.key === 'Enter') {
            if (props.items?.[selectedIndex]) props.command(props.items[selectedIndex]);
            return true;
          }
          return false;
        },
        onExit: () => {
          if (popup) { popup.remove(); popup = null; }
        },
      };
    },
  };
}

// ─── Main component ─────────────────────────────────────────────────────────

export default function LivingEssay() {
  const { canWrite } = useAuth();
  const navigate = useNavigate();
  const { essayId } = useParams();

  const [allNodes, setAllNodes] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [loadingNodes, setLoadingNodes] = useState(true);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [currentId, setCurrentId] = useState(essayId || null);
  const [published, setPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [error, setError] = useState(null);

  // Right panel — preview of selected node or tag
  const [preview, setPreview] = useState(null); // { type: 'node'|'tag', data }
  const [previewLoading, setPreviewLoading] = useState(false);

  // Tracked node IDs and tag refs in the essay
  const [nodeIds, setNodeIds] = useState(new Set());
  const [tagRefs, setTagRefs] = useState(new Set());

  // ─── Load data ────────────────────────────────────────────────────────

  useEffect(() => {
    getNodes({ slim: 1, limit: 1000 })
      .then(({ nodes }) => {
        setAllNodes(nodes || []);
        // Collect all unique tags from all nodes
        const ts = new Set();
        (nodes || []).forEach(n => {
          (n.tags || []).forEach(t => ts.add(t));
          (n.ideas || []).forEach(t => ts.add(t));
        });
        setAllTags([...ts].sort());
      })
      .catch(() => {})
      .finally(() => setLoadingNodes(false));

    getEssays().then(({ items }) => setSaved(items || [])).catch(() => {});

    // If essayId is in URL, load it
    if (essayId) {
      getEssay(essayId).then(({ essay }) => {
        setTitle(essay.title || '');
        setSummary(essay.summary || '');
        setContent(essay.content || '');
        setPublished(essay.published || false);
        setNodeIds(new Set(essay.nodeIds || []));
        setTagRefs(new Set(essay.tagRefs || []));
        setCurrentId(essay.id);
      }).catch(() => {});
    }
  }, [essayId]);

  // ─── TipTap editor ────────────────────────────────────────────────────

  // Store allNodes/allTags in refs so the suggestion config stays stable
  const allNodesRef = useRef(allNodes);
  const allTagsRef = useRef(allTags);
  useEffect(() => { allNodesRef.current = allNodes; }, [allNodes]);
  useEffect(() => { allTagsRef.current = allTags; }, [allTags]);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      LinkExt.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: 'Begin writing your essay... Use @ to tag a work, ~ to tag an idea...' }),
      Mention.extend({
        parseHTML() {
          return [{ tag: 'span.essay-node-mention[data-id]' }];
        },
        renderHTML({ node: n }) {
          return ['span', { class: 'essay-node-mention', 'data-id': n.attrs.id, 'data-label': n.attrs.label }, `@${n.attrs.label}`];
        },
        addAttributes() {
          return {
            id: { default: null, parseHTML: el => el.getAttribute('data-id') },
            label: { default: null, parseHTML: el => el.getAttribute('data-label') || (el.textContent || '').replace(/^@/, '') },
          };
        },
      }).configure({
        HTMLAttributes: { class: 'essay-node-mention' },
        suggestion: buildSuggestion(allNodesRef, allTagsRef, '@'),
      }),
      Mention.extend({
        name: 'tagMention',
        parseHTML() {
          return [{ tag: 'span.essay-tag-mention[data-id]' }];
        },
        renderHTML({ node: n }) {
          return ['span', { class: 'essay-tag-mention', 'data-id': n.attrs.id, 'data-label': n.attrs.label }, `~${n.attrs.label}`];
        },
        addAttributes() {
          return {
            id: { default: null, parseHTML: el => el.getAttribute('data-id') },
            label: { default: null, parseHTML: el => el.getAttribute('data-label') || (el.textContent || '').replace(/^~/, '') },
          };
        },
      }).configure({
        HTMLAttributes: { class: 'essay-tag-mention' },
        suggestion: buildSuggestion(allNodesRef, allTagsRef, '~'),
      }),
    ],
    content: content || '',
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      setContent(html);

      // Extract node IDs and tag refs from the editor JSON
      const nids = new Set();
      const trefs = new Set();
      const doc = ed.getJSON();
      function walk(n) {
        if (n.type === 'mention' && n.attrs?.id) {
          // Node mentions have plain IDs, tag mentions have 'tag:' prefix
          if (n.attrs.id.startsWith('tag:')) trefs.add(n.attrs.id.replace(/^tag:/, ''));
          else nids.add(n.attrs.id);
        }
        if (n.type === 'tagMention' && n.attrs?.id) {
          trefs.add(n.attrs.id.replace(/^tag:/, ''));
        }
        if (n.content) n.content.forEach(walk);
      }
      walk(doc);
      setNodeIds(nids);
      setTagRefs(trefs);

      // Also scan HTML for mentions as fallback (in case JSON types don't match)
      const htmlContent = ed.getHTML();
      const nodeMatches = htmlContent.matchAll(/data-id="([^"]+)"/g);
      for (const m of nodeMatches) {
        const id = m[1];
        if (id.startsWith('tag:')) trefs.add(id.replace(/^tag:/, ''));
        else nids.add(id);
      }
      setNodeIds(new Set(nids));
      setTagRefs(new Set(trefs));
    },
  });

  // Update editor content when loading a saved essay and extract mentions
  useEffect(() => {
    if (editor && content) {
      const currentHtml = editor.getHTML();
      if (!currentHtml.includes(content.slice(0, 20))) {
        editor.commands.setContent(content);
      }
      // Always extract mentions from the content HTML for the sidebar
      const nids = new Set();
      const trefs = new Set();
      const nodeMatches = content.matchAll(/class="essay-node-mention"[^>]*data-id="([^"]+)"/g);
      for (const m of nodeMatches) nids.add(m[1]);
      const tagMatches = content.matchAll(/class="essay-tag-mention"[^>]*data-id="([^"]+)"/g);
      for (const m of tagMatches) trefs.add(m[1].replace(/^tag:/, ''));
      if (nids.size > 0 || trefs.size > 0) {
        setNodeIds(nids);
        setTagRefs(trefs);
      }
    }
  }, [currentId, editor, content]);

  // ─── Handle click on a mention in the editor ─────────────────────────
  useEffect(() => {
    if (!editor) return;
    const el = editor.view.dom;
    const handler = async (e) => {
      const mention = e.target.closest('.essay-node-mention');
      const tagMen = e.target.closest('.essay-tag-mention');
      if (mention) {
        const id = mention.getAttribute('data-id');
        if (id) {
          setPreviewLoading(true);
          try {
            const { node } = await getNode(id);
            setPreview({ type: 'node', data: node });
          } catch (_) {}
          setPreviewLoading(false);
        }
      } else if (tagMen) {
        const label = tagMen.getAttribute('data-label');
        if (label) {
          const tag = label.replace(/^~/, '');
          // Find all nodes with this tag
          const matching = allNodes.filter(n =>
            (n.tags || []).includes(tag) || (n.ideas || []).includes(tag)
          ).slice(0, 10);
          setPreview({ type: 'tag', tag, nodes: matching });
        }
      }
    };
    el.addEventListener('click', handler);
    return () => el.removeEventListener('click', handler);
  }, [editor, allNodes]);

  // ─── Save ─────────────────────────────────────────────────────────────

  async function handleSave(publish = false) {
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const body = {
        id: currentId,
        title: title.trim(),
        summary: summary.trim() || null,
        content,
        nodeIds: [...nodeIds],
        tagRefs: [...tagRefs],
        published: publish || published,
      };
      const { id } = await saveEssay(body);
      setCurrentId(id);
      if (publish) setPublished(true);
      const { items } = await getEssays();
      setSaved(items || []);
    } catch (err) {
      setError(err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function loadSavedEssay(entry) {
    navigate(`/essay/${entry.id}`);
    setShowLibrary(false);
  }

  async function handleDeleteSaved(id) {
    try {
      await deleteEssay(id);
      setSaved(prev => prev.filter(s => s.id !== id));
      if (currentId === id) {
        setCurrentId(null);
        setTitle('');
        setSummary('');
        setContent('');
        setPublished(false);
        if (editor) editor.commands.clearContent();
      }
    } catch (_) {}
  }

  function handleNew() {
    setCurrentId(null);
    setTitle('');
    setSummary('');
    setContent('');
    setPublished(false);
    setPreview(null);
    setNodeIds(new Set());
    setTagRefs(new Set());
    if (editor) editor.commands.clearContent();
    navigate('/essay');
  }

  // ─── Render ───────────────────────────────────────────────────────────

  return (
    <div className="essay-page">
      {/* Header */}
      <div className="essay-header">
        <div style={{ flex: 1 }}>
          <h1 className="page-title" style={{ fontSize: '1.4rem' }}>Living Essay</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-ghost" onClick={handleNew}>New</button>
          {saved.length > 0 && (
            <button className="btn btn-ghost" onClick={() => setShowLibrary(!showLibrary)}>
              {showLibrary ? 'Close' : `Saved (${saved.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="essay-layout">
        {/* ─── Left column (2/3) ──────────────────────────────────────── */}
        <div className="essay-main">
          {/* Title + Summary row */}
          <div className="essay-title-row">
            <input
              className="essay-title-input"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Title of the essay"
            />
            <textarea
              className="essay-summary-input"
              value={summary}
              onChange={e => setSummary(e.target.value)}
              placeholder="A brief summary..."
              rows={2}
            />
          </div>

          {/* Editor */}
          <div className="essay-editor-wrap">
            {editor && (
              <>
                <div className="tiptap-toolbar">
                  <button type="button" className={editor.isActive('bold') ? 'active' : ''} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}><b>B</b></button>
                  <button type="button" className={editor.isActive('italic') ? 'active' : ''} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}><i>I</i></button>
                  <button type="button" className={editor.isActive('underline') ? 'active' : ''} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleUnderline().run(); }}><u>U</u></button>
                  <button type="button" className={editor.isActive('heading', { level: 2 }) ? 'active' : ''} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleHeading({ level: 2 }).run(); }}>H</button>
                  <button type="button" className={editor.isActive('blockquote') ? 'active' : ''} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleBlockquote().run(); }}>❝</button>
                </div>
                <EditorContent editor={editor} className="essay-editor" />
              </>
            )}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn btn-primary" onClick={() => handleSave(false)} disabled={saving || !title.trim() || !canWrite} title={!canWrite ? 'Sign in to save' : undefined}>
              {saving ? 'Saving...' : currentId ? 'Save changes' : 'Save essay'}
            </button>
            {currentId && !published && canWrite && (
              <button className="btn btn-ghost" onClick={() => handleSave(true)} disabled={saving}>
                Publish
              </button>
            )}
            {currentId && published && (
              <Link to={`/read/${currentId}`} className="btn btn-ghost" target="_blank">
                View Living Essay →
              </Link>
            )}
            {currentId && published && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                Share: {window.location.origin}/read/{currentId}
              </span>
            )}
          </div>

          {error && <div className="error-msg" style={{ marginTop: '0.5rem' }}>{error}</div>}

          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            Use <span style={{ color: 'var(--gold-dim)' }}>@</span> to tag a work &middot; <span style={{ color: 'var(--gold-dim)' }}>~</span> to tag an idea or topic
          </div>
        </div>

        {/* ─── Right column (1/3) ─────────────────────────────────────── */}
        <div className="essay-sidebar">
          <div className="essay-sidebar-label">Works in this essay</div>

          {/* Node list */}
          {[...nodeIds].map(nid => {
            const n = allNodes.find(nn => nn.id === nid);
            if (!n) return null;
            const cover = n.imageUrl || n.coverUrl;
            return (
              <div key={nid} className="essay-sidebar-node" onClick={() => {
                setPreviewLoading(true);
                getNode(nid).then(({ node }) => { setPreview({ type: 'node', data: node }); setPreviewLoading(false); }).catch(() => setPreviewLoading(false));
              }}>
                {cover ? (
                  <img src={cover} alt="" className="essay-sidebar-node-thumb" />
                ) : (
                  <div className="essay-sidebar-node-thumb essay-sidebar-node-placeholder">{TYPE_ICONS[n.type] || '○'}</div>
                )}
                <div>
                  <div className="essay-sidebar-node-title">{n.title}</div>
                  <div className="essay-sidebar-node-sub">{n.author || n.artist || ''}</div>
                </div>
              </div>
            );
          })}

          {tagRefs.size > 0 && (
            <>
              <div className="essay-sidebar-label" style={{ marginTop: '1rem' }}>Ideas referenced</div>
              <div className="tags" style={{ gap: '0.25rem' }}>
                {[...tagRefs].map(t => (
                  <span key={t} className="tag idea-tag" style={{ cursor: 'pointer', fontSize: '0.65rem' }}
                    onClick={() => {
                      const matching = allNodes.filter(n =>
                        (n.tags || []).includes(t) || (n.ideas || []).includes(t)
                      ).slice(0, 10);
                      setPreview({ type: 'tag', tag: t, nodes: matching });
                    }}
                  >{t}</span>
                ))}
              </div>
            </>
          )}

          {/* Preview panel */}
          {preview && preview.type === 'node' && preview.data && (
            <div className="essay-preview-panel">
              <button className="essay-preview-close" onClick={() => setPreview(null)}>×</button>
              {(preview.data.imageUrl || preview.data.coverUrl) && (
                <img src={preview.data.imageUrl || preview.data.coverUrl} alt="" className="essay-preview-cover" />
              )}
              <div className="essay-preview-type">{TYPE_ICONS[preview.data.type]} {preview.data.type}</div>
              <div className="essay-preview-title">{preview.data.title}</div>
              {(preview.data.author || preview.data.artist) && (
                <div className="essay-preview-sub">{preview.data.author || preview.data.artist}</div>
              )}
              {preview.data.notes && (
                <div className="essay-preview-notes" dangerouslySetInnerHTML={{ __html: preview.data.notes.slice(0, 500) }} />
              )}
              <Link to={`/node/${preview.data.id}`} className="map-preview-link">Open →</Link>
            </div>
          )}

          {preview && preview.type === 'tag' && (
            <div className="essay-preview-panel">
              <button className="essay-preview-close" onClick={() => setPreview(null)}>×</button>
              <div className="essay-preview-type">idea / tag</div>
              <div className="essay-preview-title" style={{ color: 'var(--gold)' }}>{preview.tag}</div>
              <div style={{ marginTop: '0.5rem', fontFamily: 'var(--font-mono)', fontSize: '0.6rem', color: 'var(--text-muted)' }}>
                {preview.nodes.length} related work{preview.nodes.length !== 1 ? 's' : ''}
              </div>
              {preview.nodes.map(n => (
                <Link key={n.id} to={`/node/${n.id}`} className="essay-sidebar-node" style={{ textDecoration: 'none' }}>
                  <div>
                    <div className="essay-sidebar-node-title">{n.title}</div>
                    <div className="essay-sidebar-node-sub">{n.author || n.artist || ''}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Saved library panel */}
      {showLibrary && (
        <div className="viz-library-panel" style={{ position: 'fixed', top: '80px', right: '1rem', zIndex: 30 }}>
          <div className="viz-library-title">Saved essays</div>
          {saved.map((entry) => (
            <div key={entry.id} className="viz-library-item">
              <button className="viz-library-item-btn" onClick={() => loadSavedEssay(entry)}>
                <div className="viz-library-item-prompt">{entry.title}</div>
                <div className="viz-library-item-date">{entry.nodeCount || 0} works</div>
              </button>
              <button className="viz-library-item-del" onClick={() => handleDeleteSaved(entry.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
