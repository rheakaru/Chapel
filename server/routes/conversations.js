const express = require('express');
const router = express.Router();
const { db, admin } = require('../services/db');
const { expandConversationAngle, generateConversationVisual } = require('../services/claude');
const { fetchArticle } = require('../services/articles');
const { requireUser } = require('../middleware/auth');

const CONVERSATIONS = 'conversations';
const NODES = 'nodes';

// ─── GET / — list saved conversations ───────────────────────────────────────

router.get('/', async (req, res) => {
  try {
    const snap = await db.collection(CONVERSATIONS).orderBy('updatedAt', 'desc').limit(50).get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ items });
  } catch (err) {
    console.error('list conversations error:', err.message);
    res.status(500).json({ error: 'Failed to list conversations' });
  }
});

// ─── POST /save — create or update a conversation ──────────────────────────

router.post('/save', requireUser, async (req, res) => {
  try {
    const { id, topic, participants, userEssay, visual } = req.body;
    if (!topic || !topic.trim()) return res.status(400).json({ error: 'topic required' });
    if (!Array.isArray(participants)) return res.status(400).json({ error: 'participants required' });

    const now = admin.firestore.FieldValue.serverTimestamp();
    const data = {
      topic: topic.trim(),
      participants: participants.map(p => ({
        id: p.id,
        angle: p.angle || '',
        pulledQuotes: Array.isArray(p.pulledQuotes) ? p.pulledQuotes : [],
      })),
      userEssay: userEssay || null,
      visual: visual || null,
      updatedAt: now,
    };

    if (id) {
      await db.collection(CONVERSATIONS).doc(id).update(data);
      res.json({ id });
    } else {
      data.createdAt = now;
      const ref = await db.collection(CONVERSATIONS).add(data);
      res.status(201).json({ id: ref.id });
    }
  } catch (err) {
    console.error('save conversation error:', err.message);
    res.status(500).json({ error: 'Failed to save conversation' });
  }
});

// ─── DELETE /:id — delete a conversation ───────────────────────────────────

router.delete('/:id', requireUser, async (req, res) => {
  try {
    await db.collection(CONVERSATIONS).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    console.error('delete conversation error:', err.message);
    res.status(500).json({ error: 'Failed to delete conversation' });
  }
});

// ─── POST /generate — generate static visual spec from Claude ──────────────

router.post('/generate', requireUser, async (req, res) => {
  try {
    const { topic, participants, userEssay } = req.body;
    if (!topic || !topic.trim()) return res.status(400).json({ error: 'topic required' });
    if (!Array.isArray(participants) || participants.length === 0) {
      return res.status(400).json({ error: 'at least one participant required' });
    }

    // Load full node data for each participant
    const enrichedParticipants = [];
    for (const p of participants) {
      if (!p.id) continue;
      const doc = await db.collection(NODES).doc(p.id).get();
      if (!doc.exists) continue;
      const data = doc.data();
      enrichedParticipants.push({
        id: doc.id,
        type: data.type,
        title: data.title,
        author: data.author || data.artist || data.director || data.creator || null,
        artist: data.artist || null,
        tags: data.tags || [],
        ideas: data.ideas || [],
        angle: p.angle || '',
      });
    }

    if (enrichedParticipants.length === 0) {
      return res.status(400).json({ error: 'No valid participants found' });
    }

    const visual = await generateConversationVisual(topic.trim(), enrichedParticipants, userEssay || '');

    // Validate node IDs and clamp positions
    const validIds = new Set(enrichedParticipants.map(p => p.id));
    if (visual.nodes) {
      visual.nodes = visual.nodes.filter(n => validIds.has(n.id)).map(n => ({
        ...n,
        x: Math.max(0.05, Math.min(0.95, n.x || 0.5)),
        y: Math.max(0.05, Math.min(0.95, n.y || 0.5)),
        size: Math.max(0.6, Math.min(1.5, n.size || 1)),
      }));
    }
    if (visual.edges) {
      visual.edges = visual.edges.filter(e => validIds.has(e.from) && validIds.has(e.to));
    }
    if (visual.annotations) {
      visual.annotations = visual.annotations.map(a => ({
        ...a,
        x: Math.max(0.02, Math.min(0.98, a.x || 0.5)),
        y: Math.max(0.02, Math.min(0.98, a.y || 0.5)),
      }));
    }

    res.json({ visual });
  } catch (err) {
    console.error('generate conversation error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to generate visual' });
  }
});

// ─── POST /expand-angle — suggest tags & quotes from a user's angle ────────

router.post('/expand-angle', requireUser, async (req, res) => {
  try {
    const { nodeId, angle } = req.body;
    if (!nodeId || !angle || !angle.trim()) {
      return res.status(400).json({ error: 'nodeId and angle required' });
    }

    const doc = await db.collection(NODES).doc(nodeId).get();
    if (!doc.exists) return res.status(404).json({ error: 'Node not found' });
    const node = { id: doc.id, ...doc.data() };

    // For articles imported from a URL, we don't store the full text — re-fetch
    // it so Claude has actual content to pull quotes from.
    if (node.type === 'article' && node.sourceUrl) {
      try {
        const article = await fetchArticle(node.sourceUrl);
        if (article.text && article.text.length > 100) {
          // Inject the fetched text into notes for the Claude prompt
          node.notes = article.text;
        }
      } catch (e) {
        console.warn('expand-angle: could not re-fetch article', e.message);
      }
    }

    const result = await expandConversationAngle(angle.trim(), node);
    res.json(result);
  } catch (err) {
    console.error('expand-angle error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to expand angle' });
  }
});

module.exports = router;
