const express = require('express');
const router = express.Router();
const { tmdbSearch, bookSearch, songSearch, poemSearch } = require('../services/metadata');

/**
 * GET /api/search/autocomplete?type=movie&q=inception
 * Returns { results: [{id, label, year, ...}] }
 */
router.get('/autocomplete', async (req, res) => {
  const { type, q } = req.query;
  if (!q || q.length < 2) return res.json({ results: [] });

  try {
    let results = [];
    switch (type) {
      case 'movie':
        results = await tmdbSearch(q, 'movie');
        break;
      case 'tv':
        results = await tmdbSearch(q, 'tv');
        break;
      case 'book':
        results = await bookSearch(q);
        break;
      case 'song':
        results = await songSearch(q);
        break;
      case 'poem':
        results = await poemSearch(q);
        break;
      default:
        results = [];
    }
    res.json({ results });
  } catch (err) {
    console.error('autocomplete error:', err.message);
    res.json({ results: [] });
  }
});

/**
 * GET /api/search/metadata?type=movie&id=123456
 * Fetches full metadata for a selected item.
 */
router.get('/metadata', async (req, res) => {
  const { type, id } = req.query;
  if (!type || !id) return res.status(400).json({ error: 'type and id required' });

  try {
    const { tmdbMetadata, bookMetadata, songMetadata, poemMetadata } = require('../services/metadata');
    let meta = null;
    switch (type) {
      case 'movie': meta = await tmdbMetadata(id, 'movie'); break;
      case 'tv':    meta = await tmdbMetadata(id, 'tv');    break;
      case 'book':  meta = await bookMetadata(id);          break;
      case 'song':  meta = await songMetadata(id);          break;
      case 'poem':  meta = await poemMetadata(id);          break;
      default: return res.status(400).json({ error: 'unknown type' });
    }
    res.json({ meta });
  } catch (err) {
    console.error('metadata error:', err.message);
    res.status(500).json({ error: 'failed to fetch metadata' });
  }
});

/**
 * GET /api/search/link-meta?url=https://example.com/article
 * Fetches the page title and favicon for a URL.
 */
router.get('/link-meta', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url required' });

  try {
    const fetch = require('node-fetch');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const r = await fetch(url, {
      headers: { 'User-Agent': 'Chapel/1.0' },
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timeout);

    const html = await r.text();

    // Extract title from <title> tag or og:title
    let title = null;
    const ogMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
    if (ogMatch) {
      title = ogMatch[1];
    } else {
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) title = titleMatch[1].trim();
    }

    // Extract site name
    let siteName = null;
    const siteMatch = html.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:site_name["']/i);
    if (siteMatch) siteName = siteMatch[1];

    // Derive domain as fallback
    const domain = new URL(url).hostname.replace(/^www\./, '');

    // Favicon
    const favicon = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;

    res.json({
      title: title || domain,
      siteName: siteName || domain,
      domain,
      favicon,
      url,
    });
  } catch (err) {
    // Fallback: just return the domain
    try {
      const domain = new URL(url).hostname.replace(/^www\./, '');
      res.json({ title: domain, siteName: domain, domain, favicon: `https://www.google.com/s2/favicons?domain=${domain}&sz=32`, url });
    } catch (_) {
      res.json({ title: url, siteName: null, domain: null, favicon: null, url });
    }
  }
});

module.exports = router;
