const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { requireUser } = require('../middleware/auth');

const ESSAYS = 'essays';

// ─── GET / — list user's essays ─────────────────────────────────────────────

router.get('/', async (req, res) => {
  try {
    const snap = await db.collection(ESSAYS).orderBy('updatedAt', 'desc').limit(50).get();
    const items = snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        title: data.title,
        summary: data.summary,
        updatedAt: data.updatedAt,
        createdAt: data.createdAt,
        nodeCount: (data.nodeIds || []).length,
      };
    });
    res.json({ items });
  } catch (err) {
    console.error('list essays error:', err.message);
    res.status(500).json({ error: 'Failed to list essays' });
  }
});

// ─── GET /:id — get full essay (authenticated) ────────────────────────────

router.get('/:id', async (req, res) => {
  try {
    const doc = await db.collection(ESSAYS).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    res.json({ essay: { id: doc.id, ...doc.data() } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get essay' });
  }
});

// ─── GET /:id/public — get essay for public read-only view ─────────────────

router.get('/:id/public', async (req, res) => {
  try {
    const doc = await db.collection(ESSAYS).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    const data = doc.data();
    if (!data.published) return res.status(403).json({ error: 'This essay is not published' });

    // Track visitor
    const referrer = req.headers.referer || req.headers.referrer || null;
    const ip = req.headers['x-forwarded-for'] || req.ip;
    try {
      await db.collection(`${ESSAYS}/${req.params.id}/visitors`).add({
        referrer,
        ip: ip ? ip.split(',')[0].trim() : null,
        userAgent: req.headers['user-agent'] || null,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
      // Increment visitor count
      await doc.ref.update({
        viewCount: admin.firestore.FieldValue.increment(1),
      });
    } catch (_) {} // don't fail if tracking fails

    // Return essay with enriched node data for the reader
    const nodeIds = data.nodeIds || [];
    const enrichedNodes = {};
    for (const nid of nodeIds) {
      try {
        const ndoc = await db.collection('nodes').doc(nid).get();
        if (ndoc.exists) {
          const nd = ndoc.data();
          enrichedNodes[nid] = {
            id: nid,
            type: nd.type,
            title: nd.title,
            author: nd.author || nd.artist || nd.director || nd.creator || null,
            coverUrl: nd.coverUrl || nd.imageUrl || null,
            year: nd.year || null,
            tags: (nd.tags || []).slice(0, 8),
            ideas: (nd.ideas || []).slice(0, 5),
            summary: nd.summary || nd.description || null,
            quotes: (nd.quotes || []).slice(0, 5),
          };
        }
      } catch (_) {}
    }

    // Also enrich tag references
    const tagRefs = data.tagRefs || [];
    const enrichedTags = {};
    for (const tag of tagRefs) {
      try {
        // Find nodes that have this tag (limit 5)
        const snap = await db.collection('nodes')
          .where('tags', 'array-contains', tag)
          .limit(5)
          .get();
        enrichedTags[tag] = snap.docs.map(d => {
          const nd = d.data();
          return {
            id: d.id,
            type: nd.type,
            title: nd.title,
            author: nd.author || nd.artist || nd.director || nd.creator || null,
            coverUrl: nd.coverUrl || nd.imageUrl || null,
          };
        });
      } catch (_) {
        enrichedTags[tag] = [];
      }
    }

    res.json({
      essay: {
        id: doc.id,
        title: data.title,
        summary: data.summary,
        content: data.content, // the HTML content
        nodeIds: data.nodeIds || [],
        tagRefs: data.tagRefs || [],
        published: true,
        viewCount: (data.viewCount || 0) + 1,
      },
      nodes: enrichedNodes,
      tags: enrichedTags,
    });
  } catch (err) {
    console.error('public essay error:', err.message);
    res.status(500).json({ error: 'Failed to get essay' });
  }
});

// ─── POST /save — create or update essay ───────────────────────────────────

router.post('/save', requireUser, async (req, res) => {
  try {
    const { id, title, summary, content, nodeIds, tagRefs, published } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ error: 'title required' });

    const now = admin.firestore.FieldValue.serverTimestamp();
    const data = {
      title: title.trim(),
      summary: summary || null,
      content: content || '',
      nodeIds: nodeIds || [],
      tagRefs: tagRefs || [],
      published: published || false,
      updatedAt: now,
    };

    if (id) {
      await db.collection(ESSAYS).doc(id).update(data);
      res.json({ id });
    } else {
      data.createdAt = now;
      data.viewCount = 0;
      const ref = await db.collection(ESSAYS).add(data);
      res.status(201).json({ id: ref.id });
    }
  } catch (err) {
    console.error('save essay error:', err.message);
    res.status(500).json({ error: 'Failed to save essay' });
  }
});

// ─── DELETE /:id — delete an essay ─────────────────────────────────────────

router.delete('/:id', requireUser, async (req, res) => {
  try {
    await db.collection(ESSAYS).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete essay' });
  }
});

// ─── GET /:id/stats — visitor stats ────────────────────────────────────────

router.get('/:id/stats', async (req, res) => {
  try {
    const doc = await db.collection(ESSAYS).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });

    const snap = await db.collection(`${ESSAYS}/${req.params.id}/visitors`)
      .orderBy('timestamp', 'desc')
      .limit(100)
      .get();

    const visitors = snap.docs.map(d => d.data());
    const totalViews = doc.data().viewCount || 0;

    // Group by referrer domain
    const referrers = {};
    visitors.forEach(v => {
      const ref = v.referrer || 'direct';
      try {
        const domain = ref === 'direct' ? 'direct' : new URL(ref).hostname;
        referrers[domain] = (referrers[domain] || 0) + 1;
      } catch (_) {
        referrers['other'] = (referrers['other'] || 0) + 1;
      }
    });

    res.json({ totalViews, referrers, recentVisitors: visitors.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

module.exports = router;
