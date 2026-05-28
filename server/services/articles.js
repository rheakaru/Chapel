const fetch = require('node-fetch');

// ─── Google Docs detection ─────────────────────────────────────────────────

function isGoogleDoc(url) {
  return /docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/.test(url);
}

function googleDocExportUrl(url) {
  const m = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  return `https://docs.google.com/document/d/${m[1]}/export?format=txt`;
}

// ─── HTML metadata extraction ──────────────────────────────────────────────

function extractMeta(html) {
  const meta = {};

  // Title — prefer og:title, then <title>
  const ogTitle = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  if (ogTitle) meta.title = decodeEntities(ogTitle[1]);
  else {
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleTag) meta.title = decodeEntities(titleTag[1].trim());
  }

  // Site name
  const siteName = html.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:site_name["']/i);
  if (siteName) meta.siteName = decodeEntities(siteName[1]);

  // Author — try multiple sources
  const authorPatterns = [
    /<meta[^>]*name=["']author["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]*property=["']article:author["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]*name=["']byl["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]*name=["']sailthru\.author["'][^>]*content=["']([^"']+)["']/i,
  ];
  for (const pat of authorPatterns) {
    const m = html.match(pat);
    if (m) { meta.author = decodeEntities(m[1]); break; }
  }
  // Try JSON-LD author
  if (!meta.author) {
    const jsonLd = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
    if (jsonLd) {
      try {
        const data = JSON.parse(jsonLd[1]);
        const first = Array.isArray(data) ? data[0] : data;
        const author = first?.author;
        if (author) {
          if (typeof author === 'string') meta.author = author;
          else if (author.name) meta.author = author.name;
          else if (Array.isArray(author) && author[0]?.name) meta.author = author[0].name;
        }
      } catch (_) {}
    }
  }

  // Published date
  const datePatterns = [
    /<meta[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]*name=["']pubdate["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]*name=["']date["'][^>]*content=["']([^"']+)["']/i,
    /<time[^>]*datetime=["']([^"']+)["']/i,
  ];
  for (const pat of datePatterns) {
    const m = html.match(pat);
    if (m) { meta.publishedDate = m[1].slice(0, 10); break; }
  }

  // Description
  const desc = html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
  if (desc) meta.description = decodeEntities(desc[1]);

  // Image
  const image = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  if (image) meta.image = image[1];

  return meta;
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&lsquo;/g, '\u2018')
    .replace(/&rdquo;/g, '\u201D')
    .replace(/&ldquo;/g, '\u201C')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&ndash;/g, '\u2013');
}

// ─── Extract readable text from HTML ───────────────────────────────────────

function extractArticleText(html) {
  // Strip scripts, styles, navs, footers, asides
  let clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ');

  // Try to find <article> tag first
  const articleMatch = clean.match(/<article[\s\S]*?<\/article>/i);
  if (articleMatch) clean = articleMatch[0];

  // Strip all remaining HTML tags
  const text = clean
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return decodeEntities(text);
}

// ─── Fetch and parse an article URL ────────────────────────────────────────

async function fetchArticle(url) {
  if (isGoogleDoc(url)) {
    return fetchGoogleDoc(url);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  const r = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Chapel/1.0)',
      'Accept': 'text/html,application/xhtml+xml',
    },
    signal: controller.signal,
    redirect: 'follow',
  });
  clearTimeout(timeout);

  if (!r.ok) throw new Error(`Failed to fetch article (${r.status})`);

  const html = await r.text();
  const meta = extractMeta(html);
  const text = extractArticleText(html);
  const domain = new URL(url).hostname.replace(/^www\./, '');

  return {
    url,
    title: meta.title || domain,
    author: meta.author || null,
    publishedDate: meta.publishedDate || null,
    siteName: meta.siteName || domain,
    domain,
    description: meta.description || null,
    image: meta.image || null,
    text: text.slice(0, 50000),
    favicon: `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
  };
}

async function fetchGoogleDoc(url) {
  const exportUrl = googleDocExportUrl(url);
  if (!exportUrl) throw new Error('Invalid Google Doc URL');

  const r = await fetch(exportUrl, {
    headers: { 'User-Agent': 'Chapel/1.0' },
    redirect: 'follow',
  });
  if (!r.ok) {
    throw new Error('Could not fetch Google Doc. Make sure it is publicly viewable (Anyone with the link can view).');
  }

  const text = await r.text();
  // First non-empty line is usually the title
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const title = lines[0] || 'Untitled Google Doc';

  return {
    url,
    title,
    author: null,
    publishedDate: null,
    siteName: 'Google Docs',
    domain: 'docs.google.com',
    description: null,
    image: null,
    text: text.slice(0, 50000),
    favicon: 'https://www.google.com/s2/favicons?domain=docs.google.com&sz=64',
  };
}

module.exports = { fetchArticle, isGoogleDoc };
