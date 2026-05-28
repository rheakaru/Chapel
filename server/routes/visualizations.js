const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { generateVisualizationConcept, generateVisualization } = require('../services/claude');
const { getOrCreateDailyViz } = require('../services/dailyViz');
const { requireUser } = require('../middleware/auth');

const ADMIN_KEY = process.env.ADMIN_KEY || '';
const VIZS = 'visualizations';
const NODES = 'nodes';

function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'] || req.query.adminKey;
  if (!ADMIN_KEY || key !== ADMIN_KEY) {
    return res.status(403).json({ error: 'Unauthorized' });
  }
  next();
}

// GET /api/visualizations/daily — public, embeddable.
// Returns today's cached daily visualization, or generates a new one by picking
// a random simple word (colors, feelings, etc.) and retrying if nothing returns.
router.get('/daily', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const force = req.query.force === '1';
    const result = await getOrCreateDailyViz({ force });
    if (!result.spec) {
      return res.status(404).json({ error: 'No visualization could be generated today', attempted: result.attempted });
    }
    res.json(result);
  } catch (err) {
    console.error('daily viz error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to fetch daily visualization' });
  }
});

// GET /api/visualizations/daily/history — public: list archive of all daily visualizations
router.get('/daily/history', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 365, 1000);
    const snap = await db.collection('daily_visualizations').get();
    const items = snap.docs
      .map(d => {
        const data = d.data();
        return {
          date: d.id,
          word: data.word || null,
          title: data.spec?.title || null,
          subtitle: data.spec?.subtitle || null,
          nodeCount: (data.spec?.nodes || []).length,
          connectionCount: (data.spec?.connections || []).length,
          createdAt: data.createdAt?.toMillis?.() || null,
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, limit);
    res.json({ items });
  } catch (err) {
    console.error('daily history error:', err.message);
    res.status(500).json({ error: 'Failed to list daily visualizations' });
  }
});

// GET /api/visualizations/daily/:date — public: fetch a specific day's visualization
router.get('/daily/:date', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid date; expected YYYY-MM-DD' });
    }
    const doc = await db.collection('daily_visualizations').doc(date).get();
    if (!doc.exists) return res.status(404).json({ error: 'No visualization for that date' });
    res.json({ date, ...doc.data() });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch daily visualization' });
  }
});

// GET /api/visualizations/today — public
router.get('/today', async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const snap = await db.collection(VIZS).where('date', '==', today).where('isActive', '==', true).limit(1).get();
    if (snap.empty) return res.json({ visualization: null });
    const doc = snap.docs[0];
    res.json({ visualization: { id: doc.id, ...doc.data() } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch visualization' });
  }
});

// GET /api/visualizations — admin: list all
router.get('/', requireAdmin, async (req, res) => {
  try {
    const snap = await db.collection(VIZS).orderBy('date', 'desc').limit(30).get();
    const visualizations = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ visualizations });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list visualizations' });
  }
});

// POST /api/visualizations — admin: create
router.post('/', requireAdmin, async (req, res) => {
  try {
    const { date, type, data, title, description } = req.body;
    const vizDate = date || new Date().toISOString().slice(0, 10);

    // Deactivate previous active visualizations for this date
    const existing = await db.collection(VIZS).where('date', '==', vizDate).where('isActive', '==', true).get();
    const batch = db.batch();
    existing.docs.forEach(d => batch.update(d.ref, { isActive: false }));

    // Auto-generate concept if no title/description given
    let finalTitle = title;
    let finalDescription = description;
    if (!finalTitle || !finalDescription) {
      const nodeSnap = await db.collection(NODES).orderBy('createdAt', 'desc').limit(20).get();
      const sample = nodeSnap.docs.map(d => ({ type: d.data().type, title: d.data().title, tags: d.data().tags }));
      const concept = await generateVisualizationConcept(sample);
      finalTitle = finalTitle || concept.title;
      finalDescription = finalDescription || concept.description;
    }

    const ref = db.collection(VIZS).doc();
    batch.set(ref, {
      date: vizDate,
      type: type || 'cluster',
      data: data || {},
      title: finalTitle,
      description: finalDescription,
      isActive: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await batch.commit();
    const created = await ref.get();
    res.status(201).json({ visualization: { id: ref.id, ...created.data() } });
  } catch (err) {
    console.error('create viz error:', err.message);
    res.status(500).json({ error: 'Failed to create visualization' });
  }
});

// GET /api/visualizations/saved — public: list saved user visualizations
router.get('/saved', async (req, res) => {
  try {
    const snap = await db.collection('saved_visualizations').orderBy('createdAt', 'desc').limit(50).get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list saved visualizations' });
  }
});

// POST /api/visualizations/save — public: save a visualization
router.post('/save', requireUser, async (req, res) => {
  try {
    const { prompt, spec } = req.body;
    if (!prompt || !spec) return res.status(400).json({ error: 'prompt and spec required' });

    // Check if this prompt is already saved, update if so
    const existing = await db.collection('saved_visualizations').where('prompt', '==', prompt).limit(1).get();
    if (!existing.empty) {
      const doc = existing.docs[0];
      await doc.ref.update({ spec, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      return res.json({ id: doc.id });
    }

    const ref = await db.collection('saved_visualizations').add({
      prompt,
      spec,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    res.status(201).json({ id: ref.id });
  } catch (err) {
    console.error('save viz error:', err.message);
    res.status(500).json({ error: 'Failed to save visualization' });
  }
});

// DELETE /api/visualizations/saved/:id — public: delete a saved visualization
router.delete('/saved/:id', requireUser, async (req, res) => {
  try {
    await db.collection('saved_visualizations').doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete visualization' });
  }
});

// POST /api/visualizations/generate — public: AI-generated visualization from prompt
router.post('/generate', requireUser, async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt || prompt.trim().length < 3) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    // Load all nodes with relevant fields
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
        rating: data.rating || null,
        tags: data.tags || [],
        ideas: data.ideas || [],
        country: data.country || null,
        genres: data.genres || [],
        coverUrl: data.coverUrl || null,
        imageUrl: data.imageUrl || null,
      };
    });

    // Build lookup for validation
    const nodeMap = {};
    nodes.forEach(n => { nodeMap[n.id] = n; });

    // Pre-filter: score nodes by relevance to the prompt to reduce what we send to Claude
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
      // Also give a base score for nodes that have tags/ideas (richer data)
      if ((n.tags || []).length > 0) score += 1;
      if ((n.ideas || []).length > 0) score += 1;
      return { node: n, score };
    });

    // Top 60 by relevance — Claude only picks 8-20 of these, more is wasted tokens
    scored.sort((a, b) => b.score - a.score);
    const candidates = scored.slice(0, 60).map(s => s.node);

    // Generate visualization spec with filtered candidates
    const spec = await generateVisualization(prompt.trim(), candidates);

    // Validate: filter to real node IDs, enrich with actual node data
    const enrichedNodes = (spec.nodeIds || [])
      .filter(sn => nodeMap[sn.id])
      .map(sn => {
        const real = nodeMap[sn.id];
        return {
          id: real.id,
          type: real.type,
          title: real.title,
          author: real.author || real.artist || real.director || real.creator || null,
          year: real.year || null,
          tags: real.tags || [],
          coverUrl: real.coverUrl || null,
          imageUrl: real.imageUrl || null,
          rating: real.rating || null,
          reason: sn.reason || null,
        };
      });

    // Validate connections
    const validIds = new Set(enrichedNodes.map(n => n.id));
    const connections = (spec.connections || []).filter(c => validIds.has(c.from) && validIds.has(c.to));

    res.json({
      spec: {
        title: spec.title || prompt.trim(),
        subtitle: spec.subtitle || null,
        nodes: enrichedNodes,
        connections,
      },
      prompt: prompt.trim(),
    });
  } catch (err) {
    console.error('generate viz error:', err.message);
    res.status(500).json({ error: 'Failed to generate visualization' });
  }
});

module.exports = router;
