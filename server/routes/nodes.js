const express = require('express');
const router = express.Router();
const { db, storage, admin } = require('../services/db');
const { identifyArtwork, extractTags, extractIdeas, extractArticleContent, findYears } = require('../services/claude');
const { fetchArticle, isGoogleDoc } = require('../services/articles');
const { fetchRssFeed, resolveSubstackFeedUrl, resolveMediumFeedUrl, fetchArenaAllBlocks } = require('../services/feeds');
const { requireUser } = require('../middleware/auth');

const sharp = require('sharp');
const { PDFParse } = require('pdf-parse');

const NODES = 'nodes';

// ─── Convert HEIC to JPEG ────────────────────────────────────────────────────

router.post('/convert-image', requireUser, async (req, res) => {
  try {
    const { base64, mimeType } = req.body;
    if (!base64) return res.status(400).json({ error: 'base64 required' });

    const inputBuf = Buffer.from(base64, 'base64');
    const jpegBuf = await sharp(inputBuf)
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const jpegBase64 = jpegBuf.toString('base64');
    res.json({ base64: jpegBase64, mimeType: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${jpegBase64}` });
  } catch (err) {
    console.error('convert-image error:', err.message);
    res.status(500).json({ error: 'Failed to convert image' });
  }
});

// ─── List nodes ───────────────────────────────────────────────────────────────

router.get('/', async (req, res) => {
  try {
    const { type, tag, limit = 1000, slim } = req.query;
    // When filtering by type/tag, skip the composite orderBy and sort in JS —
    // avoids depending on a composite Firestore index that may still be building.
    let q;
    if (type) {
      q = db.collection(NODES).where('type', '==', type).limit(Number(limit));
    } else if (tag) {
      q = db.collection(NODES).where('tags', 'array-contains', tag).limit(Number(limit));
    } else {
      q = db.collection(NODES).orderBy('createdAt', 'desc').limit(Number(limit));
    }

    const snap = await q.get();
    let nodes = snap.docs.map(d => {
      const data = d.data();
      if (slim === '1') {
        // Return only fields needed for the grid view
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
          shell: data.shell || false,
          dateAdded: data.dateAdded || null,
        };
      }
      return { id: d.id, ...data };
    });
    // If we skipped the indexed orderBy, sort in JS by createdAt desc
    if (type || tag) {
      nodes.sort((a, b) => {
        const am = a.createdAt?._seconds || a.createdAt?.seconds || 0;
        const bm = b.createdAt?._seconds || b.createdAt?.seconds || 0;
        return bm - am;
      });
    }
    res.json({ nodes });
  } catch (err) {
    console.error('list nodes error:', err.message);
    res.status(500).json({ error: 'Failed to fetch nodes' });
  }
});

// ─── Get single node ──────────────────────────────────────────────────────────

router.get('/:id', async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    res.json({ node: { id: doc.id, ...doc.data() } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch node' });
  }
});

// ─── Create node ──────────────────────────────────────────────────────────────

router.post('/', requireUser, async (req, res) => {
  try {
    const { type, metadata, notes, rating, dateAdded, tags: userTags } = req.body;
    if (!type || !metadata?.title) {
      return res.status(400).json({ error: 'type and metadata.title required' });
    }

    // Extract AI tags (merge with any user-provided tags)
    let aiTags = [];
    try {
      aiTags = await extractTags(type, metadata, notes);
    } catch (_) {}
    const tags = [...new Set([...(metadata.tags || []), ...(userTags || []), ...aiTags])];

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nodeData = {
      type,
      ...metadata,
      notes: notes || '',
      rating: (rating !== undefined && rating !== null) ? Number(rating) : null,
      dateAdded: dateAdded || null,
      tags,
      createdAt: now,
      updatedAt: now,
    };

    const ref = await db.collection(NODES).add(nodeData);
    const created = await ref.get();
    res.status(201).json({ node: { id: ref.id, ...created.data() } });
  } catch (err) {
    console.error('create node error:', err.message);
    res.status(500).json({ error: 'Failed to create node' });
  }
});

// ─── Bulk create nodes ────────────────────────────────────────────────────────

router.post('/bulk', requireUser, async (req, res) => {
  try {
    const { type, items } = req.body;
    // items: [{title, metadata...}] — metadata pre-resolved by client
    if (!type || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'type and items[] required' });
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    const batch = db.batch();
    const ids = [];

    for (const item of items.slice(0, 50)) { // max 50 per bulk
      const { metadata, notes, rating, dateAdded, tags: userTags } = item;
      if (!metadata?.title) continue;

      let aiTags = [];
      try { aiTags = await extractTags(type, metadata, notes); } catch (_) {}
      const tags = [...new Set([...(metadata.tags || []), ...(userTags || []), ...aiTags])];

      const ref = db.collection(NODES).doc();
      ids.push(ref.id);
      batch.set(ref, {
        type,
        ...metadata,
        notes: notes || '',
        rating: (rating !== undefined && rating !== null) ? Number(rating) : null,
        dateAdded: dateAdded || null,
        tags,
        createdAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();
    res.status(201).json({ ids, count: ids.length });
  } catch (err) {
    console.error('bulk create error:', err.message);
    res.status(500).json({ error: 'Failed to bulk create nodes' });
  }
});

// ─── CSV bulk import (shell nodes, skip duplicates) ──────────────────────────

router.post('/import-csv', requireUser, async (req, res) => {
  try {
    const { type, items } = req.body;
    // items: [{ title, author, notes, coverUrl, year }]
    if (!type || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'type and items[] required' });
    }

    // Fetch all existing nodes of this type to check for duplicates
    const existingSnap = await db.collection(NODES).where('type', '==', type).get();
    const existingByTitle = {};
    existingSnap.docs.forEach(doc => {
      const data = doc.data();
      const key = (data.title || '').toLowerCase().trim();
      existingByTitle[key] = { id: doc.id, ...data };
    });

    const now = admin.firestore.FieldValue.serverTimestamp();
    let created = 0;
    let skipped = 0;
    let updatedReviews = 0;

    // Process in batches of 500 (Firestore batch limit)
    const batchSize = 450;
    let batch = db.batch();
    let batchCount = 0;

    for (const item of items) {
      if (!item.title?.trim()) continue;
      const key = item.title.toLowerCase().trim();
      const existing = existingByTitle[key];

      if (existing) {
        // If existing node has no notes but CSV has notes, update it
        if (item.notes && (!existing.notes || existing.notes.trim() === '')) {
          const ref = db.collection(NODES).doc(existing.id);
          batch.update(ref, { notes: item.notes, updatedAt: now });
          batchCount++;
          updatedReviews++;
        } else {
          skipped++;
        }
      } else {
        // Create shell node
        const ref = db.collection(NODES).doc();
        const nodeData = {
          type,
          title: item.title.trim(),
          author: item.author || null,
          coverUrl: item.coverUrl || null,
          year: item.year || null,
          notes: item.notes || '',
          rating: null,
          dateAdded: null,
          tags: [],
          shell: type !== 'quote', // quotes don't need fleshing out
          createdAt: now,
          updatedAt: now,
        };
        // Quote-specific fields
        if (type === 'quote') {
          if (item.source) nodeData.source = item.source;
          if (item.sourceUrl) nodeData.sourceUrl = item.sourceUrl;
          if (item.sourceTitle) nodeData.sourceTitle = item.sourceTitle;
          if (item.sourceDomain) nodeData.sourceDomain = item.sourceDomain;
          if (item.sourceFavicon) nodeData.sourceFavicon = item.sourceFavicon;
        }
        batch.set(ref, nodeData);
        batchCount++;
        created++;
        existingByTitle[key] = nodeData; // prevent duplicates within same CSV
      }

      if (batchCount >= batchSize) {
        await batch.commit();
        batch = db.batch();
        batchCount = 0;
      }
    }

    if (batchCount > 0) await batch.commit();
    res.status(201).json({ created, skipped, updatedReviews });
  } catch (err) {
    console.error('csv import error:', err.message);
    res.status(500).json({ error: 'Failed to import CSV' });
  }
});

// ─── Flesh out a shell node with metadata from API ───────────────────────────

router.post('/:id/flesh-out', requireUser, async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    const node = doc.data();

    const { bookSearch, bookMetadata } = require('../services/metadata');
    let meta = null;

    if (node.type === 'book') {
      const results = await bookSearch(node.title);
      if (results[0]) {
        meta = await bookMetadata(results[0].id);
      }
    }
    // Could extend to other types later

    if (!meta) return res.status(404).json({ error: 'Could not find metadata' });

    // Merge: keep existing notes/rating, add new metadata
    const updates = {
      coverUrl: meta.coverUrl || node.coverUrl || null,
      author: meta.author || node.author || null,
      year: meta.year || node.year || null,
      genres: meta.genres || [],
      description: meta.description || null,
      olKey: meta.olKey || null,
      tags: [...new Set([...(node.tags || []), ...(meta.tags || [])])],
      shell: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection(NODES).doc(req.params.id).update(updates);
    const updated = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: updated.id, ...updated.data() } });
  } catch (err) {
    console.error('flesh-out error:', err.message);
    res.status(500).json({ error: 'Failed to fetch metadata' });
  }
});

// ─── Bulk create artworks with images ─────────────────────────────────────────

router.post('/bulk-artwork', requireUser, async (req, res) => {
  try {
    const { groups } = req.body;
    // groups: [{ images: [{ base64, mimeType }], notes }]
    if (!Array.isArray(groups) || groups.length === 0) {
      return res.status(400).json({ error: 'groups[] required' });
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    const results = [];

    for (const group of groups.slice(0, 75)) { // max 75 nodes per batch
      const { images, notes } = group;
      if (!images || images.length === 0) continue;

      // Create the node as a shell — no Claude identification yet
      const ref = db.collection(NODES).doc();

      // Upload all images for this node
      const bucket = storage.bucket();
      const imageUrls = [];

      for (let i = 0; i < images.length; i++) {
        const { base64, mimeType = 'image/jpeg' } = images[i];
        let buffer = Buffer.from(base64, 'base64');
        let finalMime = mimeType;

        // Convert HEIC/HEIF to JPEG since browsers can't display HEIC
        const isHeic = mimeType.includes('heic') || mimeType.includes('heif');
        if (isHeic) {
          try {
            buffer = await sharp(buffer)
              .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
              .jpeg({ quality: 88 })
              .toBuffer();
            finalMime = 'image/jpeg';
          } catch (convErr) {
            console.warn('HEIC conversion failed, storing raw:', convErr.message);
            // Store raw HEIC as fallback — will still work for Claude identification
          }
        }

        const ext = finalMime === 'image/jpeg' ? 'jpeg' : (finalMime.split('/')[1] || 'jpg');
        const filename = `artwork/${ref.id}${images.length > 1 ? `-${i}` : ''}.${ext}`;
        const file = bucket.file(filename);

        await file.save(buffer, {
          metadata: { contentType: finalMime },
          public: true,
        });

        imageUrls.push(`https://storage.googleapis.com/${bucket.name}/${filename}`);
      }

      const nodeData = {
        type: 'artwork',
        title: 'Unidentified artwork',
        notes: notes || '',
        rating: null,
        dateAdded: null,
        tags: [],
        shell: true,
        imageUrl: imageUrls[0],
        ...(imageUrls.length > 1 ? { additionalImages: imageUrls.slice(1) } : {}),
        createdAt: now,
        updatedAt: now,
      };
      await ref.set(nodeData);
      results.push({ id: ref.id, title: 'Unidentified artwork' });
    }

    res.status(201).json({ nodes: results, count: results.length });
  } catch (err) {
    console.error('bulk artwork error:', err.message);
    res.status(500).json({ error: 'Failed to create artworks' });
  }
});

// ─── Identify artwork via Claude (for shell artwork nodes) ───────────────────

router.post('/:id/identify-artwork', requireUser, async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    const node = doc.data();

    if (node.type !== 'artwork') return res.status(400).json({ error: 'Not an artwork node' });

    const imgUrl = node.imageUrl;
    if (!imgUrl) return res.status(400).json({ error: 'No image to identify' });

    // Fetch the image from storage and convert to base64
    const fetch = require('node-fetch');
    const imgRes = await fetch(imgUrl);
    const imgBuffer = await imgRes.buffer();
    const base64 = imgBuffer.toString('base64');
    const contentType = imgRes.headers.get('content-type') || 'image/jpeg';

    const identified = await identifyArtwork(base64, contentType);

    const updates = {
      ...identified,
      shell: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection(NODES).doc(req.params.id).update(updates);
    const updated = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: updated.id, ...updated.data() } });
  } catch (err) {
    console.error('identify-artwork error:', err.message);
    res.status(500).json({ error: 'Failed to identify artwork' });
  }
});

// ─── Extract article from URL ────────────────────────────────────────────────

router.post('/extract-article', requireUser, async (req, res) => {
  try {
    const { url } = req.body;
    if (!url || !url.trim()) return res.status(400).json({ error: 'url required' });

    // Fetch the article
    const article = await fetchArticle(url.trim());

    // Extract ideas/quotes/tags via Claude
    let extracted = { ideas: [], quotes: [], tags: [], summary: null };
    if (article.text && article.text.length > 100) {
      try {
        extracted = await extractArticleContent(article.title, article.author, article.text);
      } catch (e) {
        console.warn('Claude extraction failed:', e.message);
      }
    }

    // Detect if Rhea is the author
    const authorLower = (article.author || '').toLowerCase();
    const byMe = authorLower.includes('rhea karuturi') || authorLower.includes('rhea') && authorLower.includes('karuturi');

    // Build tags: extracted tags + ideas merged, plus "by-me" if applicable
    const tags = [...new Set([
      ...(extracted.tags || []),
      ...(extracted.ideas || []),
      ...(byMe ? ['by-rhea'] : []),
      'article',
    ])];

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nodeData = {
      type: 'article',
      title: article.title,
      author: article.author || null,
      sourceUrl: article.url,
      sourceDomain: article.domain,
      sourceSiteName: article.siteName,
      sourceFavicon: article.favicon,
      publishedDate: article.publishedDate || null,
      description: article.description || null,
      imageUrl: article.image || null,
      ideas: extracted.ideas || [],
      quotes: extracted.quotes || [],
      summary: extracted.summary || null,
      tags,
      byMe,
      notes: '',
      dateAdded: null,
      createdAt: now,
      updatedAt: now,
    };

    const ref = await db.collection(NODES).add(nodeData);
    const created = await ref.get();
    res.status(201).json({ node: { id: ref.id, ...created.data() } });
  } catch (err) {
    console.error('extract-article error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to extract article' });
  }
});

// ─── Extract article from uploaded PDF ───────────────────────────────────────

router.post('/extract-pdf', requireUser, async (req, res) => {
  try {
    const { base64, filename } = req.body;
    if (!base64) return res.status(400).json({ error: 'base64 required' });

    const buffer = Buffer.from(base64, 'base64');
    // pdf-parse v2 exposes a PDFParse class rather than a default function
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    let textResult, infoResult;
    try {
      textResult = await parser.getText();
      infoResult = await parser.getInfo();
    } finally {
      try { await parser.destroy(); } catch (_) {}
    }

    const text = (textResult?.text || '').trim();
    if (text.length < 50) {
      return res.status(400).json({ error: 'Could not extract text from PDF' });
    }

    // Try to get title from PDF info or first meaningful line
    const pdfInfo = infoResult?.info || {};
    let title = pdfInfo.Title || '';
    if (!title) {
      const firstLines = text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 5);
      title = firstLines[0] || (filename || 'Untitled PDF').replace(/\.pdf$/i, '');
    }
    title = title.slice(0, 200);

    const author = pdfInfo.Author || null;

    // Extract ideas/quotes/tags
    let extracted = { ideas: [], quotes: [], tags: [], summary: null };
    try {
      extracted = await extractArticleContent(title, author, text);
    } catch (e) {
      console.warn('Claude extraction failed:', e.message);
    }

    const authorLower = (author || '').toLowerCase();
    const byMe = authorLower.includes('rhea karuturi') || (authorLower.includes('rhea') && authorLower.includes('karuturi'));

    const tags = [...new Set([
      ...(extracted.tags || []),
      ...(extracted.ideas || []),
      ...(byMe ? ['by-rhea'] : []),
      'pdf',
      'article',
    ])];

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nodeData = {
      type: 'article',
      title,
      author: author || null,
      sourceUrl: null,
      sourceDomain: 'pdf',
      sourceSiteName: 'PDF Document',
      publishedDate: pdfInfo.CreationDate || null,
      description: null,
      imageUrl: null,
      ideas: extracted.ideas || [],
      quotes: extracted.quotes || [],
      summary: extracted.summary || null,
      tags,
      byMe,
      isPdf: true,
      pageCount: infoResult?.total || null,
      notes: '',
      dateAdded: null,
      createdAt: now,
      updatedAt: now,
    };

    const ref = await db.collection(NODES).add(nodeData);
    const created = await ref.get();
    res.status(201).json({ node: { id: ref.id, ...created.data() } });
  } catch (err) {
    console.error('extract-pdf error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to extract PDF' });
  }
});

// ─── Fetch RSS feed (Substack / Medium / generic) ───────────────────────────

router.post('/fetch-feed', requireUser, async (req, res) => {
  try {
    const { url, source } = req.body;
    if (!url) return res.status(400).json({ error: 'url required' });

    let feedUrl = url.trim();
    if (source === 'substack') feedUrl = await resolveSubstackFeedUrl(feedUrl);
    else if (source === 'medium') feedUrl = resolveMediumFeedUrl(feedUrl);

    const items = await fetchRssFeed(feedUrl);

    // Check which ones already exist in the library (by sourceUrl)
    const existing = await db.collection(NODES).where('type', '==', 'article').get();
    const existingUrls = new Set();
    existing.docs.forEach(d => {
      const u = d.data().sourceUrl;
      if (u) existingUrls.add(u);
    });

    const enriched = items.map(item => ({
      ...item,
      alreadyImported: existingUrls.has(item.link),
    }));

    res.json({ items: enriched, feedUrl });
  } catch (err) {
    console.error('fetch-feed error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to fetch feed' });
  }
});

// ─── Fetch Are.na user blocks ───────────────────────────────────────────────

router.post('/fetch-arena', requireUser, async (req, res) => {
  try {
    const { slug, token } = req.body;
    if (!slug) return res.status(400).json({ error: 'slug required' });

    // Strip URL if user pasted one
    let userSlug = slug.trim();
    const m = userSlug.match(/are\.na\/([\w.-]+)/i);
    if (m) userSlug = m[1];

    const { channels, blocks } = await fetchArenaAllBlocks(userSlug, token ? token.trim() : null);

    // Check which blocks already exist (by are.na block id or source url)
    const existing = await db.collection(NODES).get();
    const existingArenaIds = new Set();
    const existingUrls = new Set();
    existing.docs.forEach(d => {
      const data = d.data();
      if (data.arenaBlockId) existingArenaIds.add(data.arenaBlockId);
      if (data.sourceUrl) existingUrls.add(data.sourceUrl);
    });

    const enriched = blocks.map(b => ({
      ...b,
      alreadyImported: existingArenaIds.has(b.id) || (b.sourceUrl && existingUrls.has(b.sourceUrl)),
    }));

    res.json({ channels: channels.length, blocks: enriched });
  } catch (err) {
    console.error('fetch-arena error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to fetch are.na data' });
  }
});

// ─── Import a single Are.na block ───────────────────────────────────────────

router.post('/import-arena-block', requireUser, async (req, res) => {
  try {
    const { block } = req.body;
    if (!block) return res.status(400).json({ error: 'block required' });

    const now = admin.firestore.FieldValue.serverTimestamp();
    let nodeData;

    // Decide node type based on block class
    if (block.class === 'Image' || block.class === 'Attachment') {
      // Image block → artwork
      nodeData = {
        type: 'artwork',
        title: block.title || 'Untitled',
        notes: block.description || '',
        imageUrl: block.imageUrl || null,
        tags: ['arena', block.channelSlug].filter(Boolean),
        arenaBlockId: block.id,
        arenaChannel: block.channelTitle,
        shell: true, // can be identified later
        createdAt: now,
        updatedAt: now,
      };
    } else if (block.class === 'Link' || block.class === 'Media') {
      // Link block → article (fetch full article via existing pipeline)
      if (block.sourceUrl) {
        try {
          const article = await fetchArticle(block.sourceUrl);
          let extracted = { ideas: [], quotes: [], tags: [], summary: null };
          if (article.text && article.text.length > 100) {
            try {
              extracted = await extractArticleContent(article.title, article.author, article.text);
            } catch (_) {}
          }
          const tags = [...new Set([
            ...(extracted.tags || []),
            ...(extracted.ideas || []),
            'arena', block.channelSlug, 'article',
          ].filter(Boolean))];
          nodeData = {
            type: 'article',
            title: article.title || block.title || 'Untitled link',
            author: article.author || null,
            sourceUrl: article.url,
            sourceDomain: article.domain,
            sourceSiteName: article.siteName,
            sourceFavicon: article.favicon,
            publishedDate: article.publishedDate || null,
            description: article.description || null,
            imageUrl: article.image || null,
            ideas: extracted.ideas || [],
            quotes: extracted.quotes || [],
            summary: extracted.summary || null,
            tags,
            arenaBlockId: block.id,
            arenaChannel: block.channelTitle,
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
        } catch (e) {
          // Fallback: store as simple link
          nodeData = {
            type: 'article',
            title: block.title || block.sourceUrl,
            sourceUrl: block.sourceUrl,
            sourceSiteName: new URL(block.sourceUrl).hostname.replace(/^www\./, ''),
            sourceDomain: new URL(block.sourceUrl).hostname.replace(/^www\./, ''),
            notes: block.description || '',
            tags: ['arena', block.channelSlug].filter(Boolean),
            arenaBlockId: block.id,
            arenaChannel: block.channelTitle,
            createdAt: now,
            updatedAt: now,
          };
        }
      } else {
        return res.status(400).json({ error: 'Link block has no URL' });
      }
    } else {
      // Text block → quote
      const text = (block.content || '').trim() || (block.title || '').trim();
      if (!text) return res.status(400).json({ error: 'Empty block' });
      nodeData = {
        type: 'quote',
        title: text,
        notes: block.description || '',
        tags: ['arena', block.channelSlug].filter(Boolean),
        arenaBlockId: block.id,
        arenaChannel: block.channelTitle,
        createdAt: now,
        updatedAt: now,
      };
    }

    const ref = await db.collection(NODES).add(nodeData);
    const created = await ref.get();
    res.status(201).json({ node: { id: ref.id, ...created.data() } });
  } catch (err) {
    console.error('import-arena-block error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to import block' });
  }
});

// ─── Extract ideas from notes ────────────────────────────────────────────────

router.post('/:id/extract-ideas', requireUser, async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    const node = doc.data();

    if (!node.notes || node.notes.replace(/<[^>]+>/g, '').trim().length < 20) {
      return res.status(400).json({ error: 'Not enough notes to extract ideas from.' });
    }

    const ideas = await extractIdeas(node.type, node.title, node.author || node.artist, node.notes);

    // Save ideas to the node and merge into tags
    const existingTags = node.tags || [];
    const mergedTags = [...new Set([...existingTags, ...ideas])];

    await db.collection(NODES).doc(req.params.id).update({
      ideas,
      tags: mergedTags,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const updated = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: updated.id, ...updated.data() }, ideas });
  } catch (err) {
    console.error('extract-ideas error:', err.message);
    res.status(500).json({ error: 'Failed to extract ideas' });
  }
});

// ─── Update node ──────────────────────────────────────────────────────────────

router.put('/:id', requireUser, async (req, res) => {
  try {
    const { notes, rating, dateAdded, metadata, tags } = req.body;
    const updates = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (notes !== undefined) updates.notes = notes;
    if (rating !== undefined) updates.rating = rating !== null ? Number(rating) : null;
    if (dateAdded !== undefined) updates.dateAdded = dateAdded;
    if (tags !== undefined) updates.tags = tags;
    if (metadata) Object.assign(updates, metadata);

    await db.collection(NODES).doc(req.params.id).update(updates);
    const doc = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: doc.id, ...doc.data() } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update node' });
  }
});

// ─── Add explicit connection between two nodes ──────────────────────────────

router.post('/:id/connections', requireUser, async (req, res) => {
  try {
    const { targetId, label } = req.body;
    if (!targetId || !label) return res.status(400).json({ error: 'targetId and label required' });

    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });

    const connections = doc.data().connections || [];
    // Avoid duplicates
    if (connections.some(c => c.targetId === targetId)) {
      // Update existing
      const updated = connections.map(c => c.targetId === targetId ? { ...c, label } : c);
      await db.collection(NODES).doc(req.params.id).update({ connections: updated });
    } else {
      connections.push({ targetId, label });
      await db.collection(NODES).doc(req.params.id).update({ connections });
    }

    // Also add reverse connection on the target
    const targetDoc = await db.collection(NODES).doc(targetId).get();
    if (targetDoc.exists) {
      const targetConns = targetDoc.data().connections || [];
      if (!targetConns.some(c => c.targetId === req.params.id)) {
        targetConns.push({ targetId: req.params.id, label });
        await db.collection(NODES).doc(targetId).update({ connections: targetConns });
      }
    }

    const updated = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: updated.id, ...updated.data() } });
  } catch (err) {
    console.error('add connection error:', err.message);
    res.status(500).json({ error: 'Failed to add connection' });
  }
});

// ─── Remove explicit connection ──────────────────────────────────────────────

router.delete('/:id/connections/:targetId', requireUser, async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });

    const connections = (doc.data().connections || []).filter(c => c.targetId !== req.params.targetId);
    await db.collection(NODES).doc(req.params.id).update({ connections });

    // Remove reverse
    const targetDoc = await db.collection(NODES).doc(req.params.targetId).get();
    if (targetDoc.exists) {
      const targetConns = (targetDoc.data().connections || []).filter(c => c.targetId !== req.params.id);
      await db.collection(NODES).doc(req.params.targetId).update({ connections: targetConns });
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove connection' });
  }
});

// ─── Get related nodes (by shared tags) ──────────────────────────────────────

router.get('/:id/related', async (req, res) => {
  try {
    const doc = await db.collection(NODES).doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Not found' });
    const node = doc.data();
    const tags = node.tags || [];

    if (tags.length === 0) return res.json({ related: [] });

    // Query for nodes sharing any of the top 5 tags (Firestore array-contains limits to 1 per query)
    // Do up to 3 parallel queries for different tags
    const queryTags = tags.slice(0, 3);
    const results = new Map();

    await Promise.all(queryTags.map(async (tag) => {
      const snap = await db.collection(NODES)
        .where('tags', 'array-contains', tag)
        .limit(20)
        .get();
      snap.docs.forEach(d => {
        if (d.id !== req.params.id && !results.has(d.id)) {
          const data = d.data();
          const sharedTags = (data.tags || []).filter(t => tags.includes(t));
          results.set(d.id, {
            id: d.id,
            type: data.type,
            title: data.title,
            author: data.author || data.artist || data.director || data.creator || null,
            coverUrl: data.coverUrl || data.imageUrl || null,
            sharedTags,
            sharedCount: sharedTags.length,
          });
        }
      });
    }));

    // Sort by number of shared tags
    const related = [...results.values()].sort((a, b) => b.sharedCount - a.sharedCount).slice(0, 12);
    res.json({ related });
  } catch (err) {
    console.error('related error:', err.message);
    res.status(500).json({ error: 'Failed to get related nodes' });
  }
});

// ─── Delete node ──────────────────────────────────────────────────────────────

router.delete('/:id', requireUser, async (req, res) => {
  try {
    await db.collection(NODES).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete node' });
  }
});

// ─── Upload artwork image ─────────────────────────────────────────────────────

router.post('/:id/image', requireUser, async (req, res) => {
  try {
    const { base64, mimeType = 'image/jpeg' } = req.body;
    if (!base64) return res.status(400).json({ error: 'base64 required' });

    const buffer = Buffer.from(base64, 'base64');
    const ext = mimeType.split('/')[1] || 'jpg';
    const filename = `artwork/${req.params.id}.${ext}`;
    const bucket = storage.bucket();
    const file = bucket.file(filename);

    await file.save(buffer, {
      metadata: { contentType: mimeType },
      public: true,
    });

    const publicUrl = `https://storage.googleapis.com/${bucket.name}/${filename}`;

    // Also identify the artwork with Claude
    const identified = await identifyArtwork(base64, mimeType);

    // Update the node with the image URL and identified metadata
    await db.collection(NODES).doc(req.params.id).update({
      imageUrl: publicUrl,
      ...identified,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const doc = await db.collection(NODES).doc(req.params.id).get();
    res.json({ node: { id: doc.id, ...doc.data() } });
  } catch (err) {
    console.error('image upload error:', err.message);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// ─── POST /find-years — backfill missing year for a batch of nodes ──────────
// Body: { ids: ["abc", "def", ...] }  (max 50 per call)
// Returns: { updated: [{id, year}], notFound: [ids], skipped: [ids] }

router.post('/find-years', requireUser, async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 50) : [];
    if (ids.length === 0) return res.json({ updated: [], notFound: [], skipped: [] });

    // Fetch the docs in parallel
    const refs = ids.map(id => db.collection(NODES).doc(id));
    const snaps = await Promise.all(refs.map(r => r.get()));

    const PLACEHOLDER_TITLES = new Set(['Unidentified artwork', 'Identifying…', 'Identifying...', 'Untitled']);
    const works = [];
    const skipped = [];
    snaps.forEach((s, i) => {
      if (!s.exists) { skipped.push(ids[i]); return; }
      const d = s.data();
      // Skip ones that already have a year
      if (d.year && String(d.year).trim()) { skipped.push(ids[i]); return; }
      const title = (d.title || '').trim();
      // Skip empty / placeholder / shell titles — Claude can't identify them
      if (!title || PLACEHOLDER_TITLES.has(title) || d.shell === true) {
        skipped.push(ids[i]);
        return;
      }
      const creator = d.author || d.artist || d.director || d.creator || '';
      works.push({ id: ids[i], type: d.type, title, creator });
    });

    if (works.length === 0) return res.json({ updated: [], notFound: [], skipped });

    const result = await findYears(works);

    // Apply updates
    const updated = [];
    const notFound = [];
    const batch = db.batch();
    for (const w of works) {
      const year = result[w.id];
      if (year) {
        batch.update(db.collection(NODES).doc(w.id), { year });
        updated.push({ id: w.id, year });
      } else {
        notFound.push(w.id);
      }
    }
    if (updated.length) await batch.commit();

    console.log(`find-years: requested=${ids.length} sent=${works.length} updated=${updated.length} notFound=${notFound.length} skipped=${skipped.length}`);

    res.json({ updated, notFound, skipped });
  } catch (err) {
    console.error('find-years error:', err.message);
    res.status(500).json({ error: 'Failed to find years' });
  }
});

module.exports = router;
