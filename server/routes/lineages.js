const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { generateLineage } = require('../services/claude');
const { requireUser } = require('../middleware/auth');

const NODES = 'nodes';
const LINEAGES = 'lineages';

async function loadAllNodes() {
  const snap = await db.collection(NODES).orderBy('createdAt', 'desc').limit(2000).get();
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      type: data.type,
      title: data.title,
      author: data.author || null,
      artist: data.artist || null,
      director: data.director || null,
      creator: data.creator || null,
      year: data.year || null,
      coverUrl: data.coverUrl || null,
      imageUrl: data.imageUrl || null,
    };
  });
}

// Loose match: lowercase title equality OR substring (in either direction),
// and if both have creators, those should also align loosely.
function matchInLibrary(item, allLibrary) {
  const itemTitle = (item.title || '').toLowerCase().trim();
  if (!itemTitle) return null;
  const itemCreator = (item.creator || '').toLowerCase().trim();
  // Also strip common articles for forgiving matches
  const stripped = itemTitle.replace(/^(the|a|an)\s+/i, '');
  for (const n of allLibrary) {
    const t = (n.title || '').toLowerCase().trim();
    if (!t) continue;
    const tStripped = t.replace(/^(the|a|an)\s+/i, '');
    const titleHit = (
      t === itemTitle ||
      tStripped === stripped ||
      t.includes(itemTitle) ||
      itemTitle.includes(t)
    );
    if (!titleHit) continue;
    // If both sides have creators, require creator overlap
    const c = (n.author || n.artist || n.director || n.creator || '').toLowerCase().trim();
    if (itemCreator && c) {
      if (c === itemCreator || c.includes(itemCreator) || itemCreator.includes(c)) return n;
      continue;
    }
    return n;
  }
  return null;
}

// Drop items that appear in both branches (same title+creator). Prefer keeping the
// branch where they semantically belong by year — if Claude disagrees with itself,
// keep ancestors entry and drop the descendants one (arbitrary tiebreak).
function dedupeBranches(ancestors, descendants) {
  const key = (it) =>
    ((it.title || '').toLowerCase().trim() + '|' + (it.creator || '').toLowerCase().trim()).replace(/^(the|a|an)\s+/i, '');
  const ancestorKeys = new Set(ancestors.map(key));
  const filteredDescendants = descendants.filter(d => !ancestorKeys.has(key(d)));
  // Also dedupe within each branch
  const seenA = new Set();
  const filteredAncestors = ancestors.filter(a => {
    const k = key(a);
    if (seenA.has(k)) return false;
    seenA.add(k);
    return true;
  });
  const seenD = new Set();
  const finalDescendants = filteredDescendants.filter(d => {
    const k = key(d);
    if (seenD.has(k)) return false;
    seenD.add(k);
    return true;
  });
  return { ancestors: filteredAncestors, descendants: finalDescendants };
}

// Add { inLibrary, libraryId, coverUrl, imageUrl } to each item by matching against the user's library.
function enrichWithLibrary(items, allLibrary, chosenId) {
  return (items || []).map(it => {
    const match = matchInLibrary(it, allLibrary);
    const inLibrary = !!match && match.id !== chosenId;
    return {
      ...it,
      inLibrary,
      libraryId: inLibrary ? match.id : null,
      coverUrl: inLibrary ? (match.coverUrl || match.imageUrl || null) : null,
      imageUrl: inLibrary ? (match.imageUrl || null) : null,
    };
  });
}

// ─── GET /:nodeId — return cached + freshly cross-referenced lineage ──────

router.get('/:nodeId', async (req, res) => {
  try {
    const doc = await db.collection(LINEAGES).doc(req.params.nodeId).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not generated yet' });
    const cached = doc.data();
    // Re-cross-reference with the current library — so works added later surface as in-library.
    const allNodes = await loadAllNodes();
    const ancestors = enrichWithLibrary(cached.ancestors || [], allNodes, req.params.nodeId);
    const descendants = enrichWithLibrary(cached.descendants || [], allNodes, req.params.nodeId);
    res.json({
      id: doc.id,
      ancestors,
      descendants,
      generatedAt: cached.generatedAt || null,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch lineage' });
  }
});

// ─── POST /:nodeId/generate — generate via Claude + cache ─────────────────

router.post('/:nodeId/generate', requireUser, async (req, res) => {
  try {
    const nodeId = req.params.nodeId;
    const workDoc = await db.collection(NODES).doc(nodeId).get();
    if (!workDoc.exists) return res.status(404).json({ error: 'Work not found' });
    const work = { id: workDoc.id, ...workDoc.data() };

    const raw = await generateLineage(work);
    const { ancestors: dedupedA, descendants: dedupedD } = dedupeBranches(
      raw.ancestors || [],
      raw.descendants || []
    );

    // Cache the raw deduped output (no library data baked in)
    await db.collection(LINEAGES).doc(nodeId).set({
      ancestors: dedupedA,
      descendants: dedupedD,
      generatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: false });

    // Cross-reference with library for the response
    const allNodes = await loadAllNodes();
    const ancestors = enrichWithLibrary(dedupedA, allNodes, nodeId);
    const descendants = enrichWithLibrary(dedupedD, allNodes, nodeId);

    res.json({ id: nodeId, ancestors, descendants });
  } catch (err) {
    console.error('generate lineage error:', err.message);
    res.status(500).json({ error: 'Failed to generate lineage' });
  }
});

// ─── DELETE /:nodeId — clear cached lineage ───────────────────────────────

router.delete('/:nodeId', requireUser, async (req, res) => {
  try {
    await db.collection(LINEAGES).doc(req.params.nodeId).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to clear lineage' });
  }
});

module.exports = router;
