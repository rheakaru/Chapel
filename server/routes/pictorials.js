const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { generatePictorial } = require('../services/claude');
const { requireUser } = require('../middleware/auth');

const NODES = 'nodes';
const SAVED = 'saved_pictorials';

// ─── GET /saved — public list ─────────────────────────────────────────────

router.get('/saved', async (req, res) => {
  try {
    const snap = await db.collection(SAVED).orderBy('createdAt', 'desc').limit(50).get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list saved pictorials' });
  }
});

// ─── GET /saved/:id — public single ───────────────────────────────────────

router.get('/saved/:id', async (req, res) => {
  try {
    const doc = await db.collection(SAVED).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    res.json({ id: doc.id, ...doc.data() });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch pictorial' });
  }
});

// ─── POST /save — owner only ──────────────────────────────────────────────

router.post('/save', requireUser, async (req, res) => {
  try {
    const { prompt, spec } = req.body;
    if (!prompt || !spec) return res.status(400).json({ error: 'prompt and spec required' });

    const existing = await db.collection(SAVED).where('prompt', '==', prompt).limit(1).get();
    if (!existing.empty) {
      const doc = existing.docs[0];
      await doc.ref.update({ spec, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      return res.json({ id: doc.id });
    }

    const ref = await db.collection(SAVED).add({
      prompt,
      spec,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    res.status(201).json({ id: ref.id });
  } catch (err) {
    console.error('save pictorial error:', err.message);
    res.status(500).json({ error: 'Failed to save pictorial' });
  }
});

// ─── DELETE /saved/:id — owner only ───────────────────────────────────────

router.delete('/saved/:id', requireUser, async (req, res) => {
  try {
    await db.collection(SAVED).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete pictorial' });
  }
});

// ─── POST /generate — owner only, calls Claude ────────────────────────────

router.post('/generate', requireUser, async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt || prompt.trim().length < 3) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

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

    // Pre-filter by relevance like /visualizations/generate
    const promptWords = prompt.trim().toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const scored = nodes.map(n => {
      let score = 0;
      const searchable = [
        n.title, n.author, n.artist, n.director, n.creator, n.country,
        ...(n.tags || []), ...(n.ideas || []), ...(n.genres || []),
      ].filter(Boolean).map(s => s.toLowerCase()).join(' ');
      for (const w of promptWords) {
        if (searchable.includes(w)) score += 3;
      }
      if ((n.tags || []).length > 0) score += 1;
      if ((n.ideas || []).length > 0) score += 1;
      return { node: n, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const candidates = scored.slice(0, 60).map(s => s.node);

    const spec = await generatePictorial(prompt.trim(), candidates);

    // Validate tokens: drop work tokens whose id isn't real, enrich with real data
    const tokens = (spec.tokens || []).map(t => {
      if (t.type === 'work') {
        const real = nodeMap[t.id];
        if (!real) return null;
        return {
          type: 'work',
          id: real.id,
          size: t.size || 'md',
          title: real.title,
          author: real.author || real.artist || real.director || real.creator || null,
          year: real.year || null,
          type_: real.type,
          tags: real.tags || [],
          coverUrl: real.coverUrl || null,
          imageUrl: real.imageUrl || null,
        };
      }
      if (t.type === 'word' && typeof t.text === 'string') {
        return { type: 'word', text: t.text };
      }
      return null;
    }).filter(Boolean);

    res.json({
      spec: {
        title: spec.title || prompt.trim(),
        subtitle: spec.subtitle || null,
        tokens,
      },
      prompt: prompt.trim(),
    });
  } catch (err) {
    console.error('generate pictorial error:', err.message);
    res.status(500).json({ error: 'Failed to generate pictorial' });
  }
});

module.exports = router;
