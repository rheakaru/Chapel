const fetch = require('node-fetch');

// ─── RSS/Atom feed parsing ─────────────────────────────────────────────────

function decodeEntities(str) {
  if (!str) return str;
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8220;/g, '\u201C')
    .replace(/&#8221;/g, '\u201D')
    .replace(/&#8216;/g, '\u2018')
    .replace(/&#8217;/g, '\u2019')
    .replace(/&#8212;/g, '\u2014')
    .replace(/&#8211;/g, '\u2013');
}

function stripCdata(s) {
  if (!s) return s;
  return s.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

function parseRssItems(xml) {
  // Extract items/entries from RSS or Atom feeds via regex
  // Works for most feeds but isn't a full XML parser
  const items = [];

  // RSS 2.0 <item> blocks
  const rssItemRegex = /<item[^>]*>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = rssItemRegex.exec(xml)) !== null) {
    const block = m[1];
    const item = parseItemBlock(block, 'rss');
    if (item) items.push(item);
  }

  // Atom <entry> blocks
  if (items.length === 0) {
    const atomEntryRegex = /<entry[^>]*>([\s\S]*?)<\/entry>/gi;
    while ((m = atomEntryRegex.exec(xml)) !== null) {
      const block = m[1];
      const item = parseItemBlock(block, 'atom');
      if (item) items.push(item);
    }
  }

  return items;
}

function parseItemBlock(block, type) {
  // Title
  const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(stripCdata(titleMatch[1])) : null;

  // Link
  let link = null;
  if (type === 'atom') {
    // Atom uses <link href="..."/> — prefer alternate/self
    const linkMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    if (linkMatch) link = linkMatch[1];
  } else {
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    if (linkMatch) link = stripCdata(linkMatch[1]).trim();
  }

  // Published date
  let pubDate = null;
  const pubMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)
    || block.match(/<published[^>]*>([\s\S]*?)<\/published>/i)
    || block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)
    || block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i);
  if (pubMatch) pubDate = stripCdata(pubMatch[1]).trim();

  // Description / summary
  const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)
    || block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
  const description = descMatch ? decodeEntities(stripCdata(descMatch[1]).replace(/<[^>]+>/g, '').slice(0, 300)) : null;

  if (!link || !title) return null;
  return { title, link, pubDate, description };
}

async function fetchRssFeed(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Chapel/1.0)' },
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timeout);
    if (!r.ok) throw new Error(`Failed to fetch feed (${r.status})`);
    const xml = await r.text();
    return parseRssItems(xml);
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

// ─── Substack / Medium URL → RSS URL ───────────────────────────────────────

async function resolveSubstackFeedUrl(input) {
  const url = input.trim().replace(/\/+$/, '');

  // Substack profile page → scrape to find publication(s)
  const profileMatch = url.match(/substack\.com\/@([\w.-]+)/i);
  if (profileMatch) {
    const profileUrl = `https://substack.com/@${profileMatch[1]}`;
    try {
      const r = await fetch(profileUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Chapel/1.0)' },
        redirect: 'follow',
      });
      if (r.ok) {
        const html = await r.text();
        // Find publication subdomains referenced on the profile
        const matches = [...html.matchAll(/https?:\/\/([\w-]+)\.substack\.com/gi)];
        const pubs = [...new Set(matches.map(m => m[1].toLowerCase()))]
          .filter(s => !['substack', 'www', 'on', 'about', 'blog', 'support'].includes(s));
        if (pubs.length > 0) {
          return `https://${pubs[0]}.substack.com/feed`;
        }
      }
    } catch (_) {}
    throw new Error('Could not find a publication for this Substack profile. Try entering the publication URL directly (e.g. yourname.substack.com).');
  }

  // Already a feed URL
  if (url.endsWith('/feed')) return url;
  // Plain URL with substack.com
  if (url.includes('substack.com') || url.startsWith('http')) {
    return url + '/feed';
  }
  // Bare subdomain
  return `https://${url.replace(/\/.*$/, '')}.substack.com/feed`;
}

function resolveMediumFeedUrl(input) {
  const url = input.trim();
  if (url.includes('/feed/')) return url;
  // Handle @username
  if (url.startsWith('@')) {
    return `https://medium.com/feed/${url}`;
  }
  // Handle medium.com/@username
  const atMatch = url.match(/medium\.com\/(@[\w.-]+)/i);
  if (atMatch) {
    return `https://medium.com/feed/${atMatch[1]}`;
  }
  // Custom domain (e.g. https://rhea.medium.com)
  if (url.startsWith('http')) {
    return url.replace(/\/+$/, '') + '/feed';
  }
  // Bare username
  return `https://medium.com/feed/@${url.replace(/^@/, '')}`;
}

// ─── Are.na via public RSS feed ────────────────────────────────────────────
// The Are.na v2 API requires authentication for /users/{slug}/channels.
// But each user has a public RSS feed at /{slug}/feed/rss that lists all
// their recent blocks across channels. We use this instead.

function parseArenaItemType(description, link) {
  // Determine block class from the HTML description
  // - <img src="..."> → Image
  // - Plain <p>text</p> or bare text → Text
  // - <a href="are.na/..."> → channel/block reference (skip these)
  if (!description) return { class: 'Text', content: '', imageUrl: null, sourceUrl: null };

  const imgMatch = description.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch) {
    return { class: 'Image', content: null, imageUrl: imgMatch[1], sourceUrl: null };
  }

  // Text block with optional embedded source link
  const text = description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { class: 'Text', content: text, imageUrl: null, sourceUrl: null };
}

function mapArenaContent(c, channelTitle, channelSlug) {
  return {
    id: c.id,
    class: c.class,
    title: c.title || c.generated_title || null,
    content: c.content || null,
    contentHtml: c.content_html || null,
    description: c.description || null,
    sourceUrl: c.source?.url || null,
    sourceTitle: c.source?.title || null,
    imageUrl: c.image?.display?.url || c.image?.original?.url || null,
    channelTitle,
    channelSlug,
  };
}

function arenaHeaders(token) {
  const h = { 'User-Agent': 'Chapel/1.0' };
  if (token) h['Authorization'] = `Bearer ${token.trim()}`;
  return h;
}

// Fetch channel contents via the public Are.na API (this endpoint is public)
async function fetchChannelContents(channelSlug, token) {
  const all = [];
  let page = 1;
  const per = 50;
  while (true) {
    const r = await fetch(`https://api.are.na/v2/channels/${encodeURIComponent(channelSlug)}/contents?per=${per}&page=${page}`, {
      headers: arenaHeaders(token),
    });
    if (!r.ok) break;
    const data = await r.json();
    const contents = data.contents || [];
    const channelTitle = data.title || channelSlug;
    for (const c of contents) all.push(mapArenaContent(c, channelTitle, channelSlug));
    if (contents.length < per) break;
    page++;
    if (page > 30) break;
  }
  return all;
}

// When an access token is provided, we can list the user's channels directly.
async function fetchUserChannelsAuthenticated(userSlug, token) {
  const channels = [];
  let page = 1;
  const per = 100;
  while (true) {
    const r = await fetch(`https://api.are.na/v2/users/${encodeURIComponent(userSlug)}/channels?per=${per}&page=${page}`, {
      headers: arenaHeaders(token),
    });
    if (!r.ok) {
      if (r.status === 401) throw new Error('Invalid Are.na access token. Get one at dev.are.na/oauth/applications.');
      break;
    }
    const data = await r.json();
    const ch = data.channels || [];
    channels.push(...ch);
    if (ch.length < per) break;
    page++;
    if (page > 20) break;
  }
  return channels;
}

async function fetchArenaAllBlocks(slug, token) {
  // Normalize slug from URL forms
  let userSlug = slug.trim();
  const m = userSlug.match(/are\.na\/(?:user\/)?([\w.-]+)/i);
  if (m) userSlug = m[1];
  userSlug = userSlug.replace(/\/.*$/, '').replace(/^@/, '');

  let channelSlugs = [];

  if (token) {
    // With auth: fetch ALL user channels via API
    try {
      const channels = await fetchUserChannelsAuthenticated(userSlug, token);
      channelSlugs = channels.map(c => c.slug);
    } catch (err) {
      throw err;
    }
  } else {
    // Without auth: fall back to scraping the RSS feed for recent channel references
    const feedUrl = `https://www.are.na/${encodeURIComponent(userSlug)}/feed/rss`;
    const r = await fetch(feedUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Chapel/1.0)' },
      redirect: 'follow',
    });
    if (!r.ok) {
      throw new Error(`Could not fetch Are.na feed (${r.status}). Make sure "${userSlug}" is your Are.na username, or provide an access token for full access.`);
    }
    const xml = await r.text();
    const set = new Set();
    const itemRegex = /<item[^>]*>([\s\S]*?)<\/item>/gi;
    let match;
    while ((match = itemRegex.exec(xml)) !== null) {
      const body = match[1];
      const linkMatch = body.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
      const link = linkMatch ? stripCdata(linkMatch[1]).trim() : '';
      const chMatch = link.match(new RegExp(`are\\.na/${userSlug}/([\\w-]+)$`, 'i'));
      if (chMatch) set.add(chMatch[1]);
    }
    channelSlugs = [...set];
    if (channelSlugs.length === 0) {
      throw new Error(`No channels found in your recent Are.na RSS feed. Provide an access token to fetch all channels.`);
    }
  }

  // Fetch contents for each discovered channel (in parallel batches)
  const allBlocks = [];
  const seenIds = new Set();
  const BATCH = 8;
  for (let i = 0; i < channelSlugs.length; i += BATCH) {
    const batch = channelSlugs.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(async (chSlug) => {
      try { return await fetchChannelContents(chSlug, token); }
      catch (_) { return []; }
    }));
    for (const items of results) {
      for (const b of items) {
        if (!seenIds.has(b.id)) {
          seenIds.add(b.id);
          allBlocks.push(b);
        }
      }
    }
  }

  return { channels: channelSlugs.length, blocks: allBlocks };
}

module.exports = {
  fetchRssFeed,
  resolveSubstackFeedUrl,
  resolveMediumFeedUrl,
  fetchArenaAllBlocks,
};
