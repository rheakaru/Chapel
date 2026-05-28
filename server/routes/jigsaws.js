const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { generateJigsaw } = require('../services/claude');
const { requireUser } = require('../middleware/auth');

const NODES = 'nodes';
const SAVED = 'saved_jigsaws';

router.get('/saved', async (req, res) => {
  try {
    const snap = await db.collection(SAVED).orderBy('createdAt', 'desc').limit(50).get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list saved jigsaws' });
  }
});

router.get('/saved/:id', async (req, res) => {
  try {
    const doc = await db.collection(SAVED).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    res.json({ id: doc.id, ...doc.data() });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch jigsaw' });
  }
});

router.post('/save', requireUser, async (req, res) => {
  try {
    const { prompt, spec, name } = req.body;
    if (!spec) return res.status(400).json({ error: 'spec required' });

    // Each save creates a NEW document. No dedupe — the same prompt can be
    // saved multiple times with different selections.
    const ref = await db.collection(SAVED).add({
      prompt: (prompt || '').trim(),
      name: (name || spec.title || prompt || 'Untitled').toString().slice(0, 120),
      spec,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    res.status(201).json({ id: ref.id });
  } catch (err) {
    console.error('save jigsaw error:', err.message);
    res.status(500).json({ error: 'Failed to save jigsaw' });
  }
});

router.delete('/saved/:id', requireUser, async (req, res) => {
  try {
    await db.collection(SAVED).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete jigsaw' });
  }
});

router.post('/generate', requireUser, async (req, res) => {
  try {
    const { prompt, count } = req.body || {};
    const N = Math.max(6, Math.min(20, Number(count) || 12));

    const snap = await db.collection(NODES).orderBy('createdAt', 'desc').limit(1000).get();
    const nodes = snap.docs.map(d => {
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
        tags: data.tags || [],
        ideas: data.ideas || [],
        country: data.country || null,
        genres: data.genres || [],
        coverUrl: data.coverUrl || null,
        imageUrl: data.imageUrl || null,
      };
    });

    const nodeMap = {};
    nodes.forEach(n => { nodeMap[n.id] = n; });

    let candidates = nodes;
    if (prompt && prompt.trim().length >= 3) {
      const promptWords = prompt.trim().toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const scored = nodes.map(n => {
        let score = 0;
        const searchable = [
          n.title, n.author, n.artist, n.director, n.creator, n.country,
          ...(n.tags || []), ...(n.ideas || []), ...(n.genres || []),
        ].filter(Boolean).map(s => s.toLowerCase()).join(' ');
        for (const w of promptWords) if (searchable.includes(w)) score += 3;
        if ((n.tags || []).length > 0) score += 1;
        if ((n.ideas || []).length > 0) score += 1;
        return { node: n, score };
      });
      scored.sort((a, b) => b.score - a.score);
      candidates = scored.slice(0, 60).map(s => s.node);
    } else {
      // No prompt: shuffle a sample so Claude gets variety
      candidates = nodes.slice().sort(() => Math.random() - 0.5).slice(0, 60);
    }

    const spec = await generateJigsaw(prompt || '', candidates, N);

    const pieces = (spec.pieces || []).map(p => {
      const real = nodeMap[p.id];
      if (!real) return null;
      return {
        id: real.id,
        keyword: (p.keyword || '').toString().toUpperCase().slice(0, 32),
        title: real.title,
        author: real.author || real.artist || real.director || real.creator || null,
        year: real.year || null,
        type_: real.type,
        tags: real.tags || [],
        coverUrl: real.coverUrl || null,
        imageUrl: real.imageUrl || null,
      };
    }).filter(Boolean);

    res.json({
      spec: {
        title: spec.title || (prompt || 'A jigsaw'),
        subtitle: spec.subtitle || null,
        pieces,
      },
      prompt: (prompt || '').trim(),
    });
  } catch (err) {
    console.error('generate jigsaw error:', err.message);
    res.status(500).json({ error: 'Failed to generate jigsaw' });
  }
});

module.exports = router;
