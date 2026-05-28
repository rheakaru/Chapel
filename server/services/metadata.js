const fetch = require('node-fetch');

const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w500';

// ─── TMDB (Movies & TV) ───────────────────────────────────────────────────────

async function tmdbSearch(query, type = 'movie') {
  if (!TMDB_API_KEY || TMDB_API_KEY === 'your-tmdb-api-key-here') return [];
  const endpoint = type === 'tv' ? 'search/tv' : 'search/movie';
  const url = `${TMDB_BASE}/${endpoint}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`;
  const r = await fetch(url);
  const data = await r.json();
  return (data.results || []).slice(0, 6).map(item => ({
    id: String(item.id),
    label: type === 'tv' ? item.name : item.title,
    year: (item.release_date || item.first_air_date || '').slice(0, 4),
    posterUrl: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
  }));
}

async function tmdbMetadata(id, type = 'movie') {
  if (!TMDB_API_KEY || TMDB_API_KEY === 'your-tmdb-api-key-here') return null;
  const endpoint = type === 'tv' ? `tv/${id}` : `movie/${id}`;
  const url = `${TMDB_BASE}/${endpoint}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits`;
  const r = await fetch(url);
  const d = await r.json();

  if (type === 'movie') {
    const director = (d.credits?.crew || []).find(c => c.job === 'Director');
    return {
      title: d.title,
      year: d.release_date?.slice(0, 4) ? Number(d.release_date.slice(0, 4)) : null,
      coverUrl: d.poster_path ? `${TMDB_IMG}${d.poster_path}` : null,
      director: director?.name || null,
      genres: (d.genres || []).map(g => g.name),
      country: (d.production_countries || [])[0]?.name || null,
      runtime: d.runtime || null,
      overview: d.overview || null,
      tmdbId: d.id,
      tags: (d.genres || []).map(g => g.name.toLowerCase()),
    };
  } else {
    const creator = (d.created_by || [])[0];
    return {
      title: d.name,
      year: d.first_air_date?.slice(0, 4) ? Number(d.first_air_date.slice(0, 4)) : null,
      coverUrl: d.poster_path ? `${TMDB_IMG}${d.poster_path}` : null,
      creator: creator?.name || null,
      genres: (d.genres || []).map(g => g.name),
      country: (d.origin_country || [])[0] || null,
      seasons: d.number_of_seasons || null,
      overview: d.overview || null,
      tmdbId: d.id,
      tags: (d.genres || []).map(g => g.name.toLowerCase()),
    };
  }
}

// ─── Open Library (Books) ─────────────────────────────────────────────────────

async function bookSearch(query) {
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(query)}&limit=6&fields=key,title,author_name,first_publish_year,isbn,cover_i,subject`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Chapel/1.0' } });
  const data = await r.json();
  return (data.docs || []).slice(0, 6).map(item => ({
    id: item.key?.replace('/works/', '') || '',
    label: item.title,
    year: item.first_publish_year ? String(item.first_publish_year) : '',
    author: (item.author_name || [])[0] || null,
    coverUrl: item.cover_i ? `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg` : null,
  }));
}

async function bookMetadata(olKey) {
  // olKey is the Open Library works key like "OL45883W"
  const url = `https://openlibrary.org/works/${olKey}.json`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Chapel/1.0' } });
  const d = await r.json();

  // Fetch author
  let author = null;
  let country = null;
  if (d.authors && d.authors[0]) {
    const authorKey = d.authors[0].author?.key || d.authors[0].key;
    if (authorKey) {
      try {
        const ar = await fetch(`https://openlibrary.org${authorKey}.json`, { headers: { 'User-Agent': 'Chapel/1.0' } });
        const ad = await ar.json();
        author = ad.name || null;
      } catch (_) {}
    }
  }

  const year = d.first_publish_date ? parseInt(d.first_publish_date) : null;
  const coverId = d.covers?.[0];
  const subjects = (d.subjects || []).slice(0, 8).map(s => s.toLowerCase());

  return {
    title: d.title,
    author,
    country,
    year: isNaN(year) ? null : year,
    coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
    genres: (d.subjects || []).slice(0, 4),
    description: typeof d.description === 'string' ? d.description : d.description?.value || null,
    olKey,
    tags: subjects.slice(0, 8),
  };
}

// ─── MusicBrainz (Songs) ─────────────────────────────────────────────────────

async function songSearch(query) {
  const url = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=6`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Chapel/1.0 (chapel@example.com)' } });
  const data = await r.json();
  return (data.recordings || []).slice(0, 6).map(rec => ({
    id: rec.id,
    label: rec.title,
    artist: (rec['artist-credit'] || [])[0]?.name || null,
    year: rec.date?.slice(0, 4) || '',
    album: (rec.releases || [])[0]?.title || null,
  }));
}

async function songMetadata(mbId) {
  const url = `https://musicbrainz.org/ws/2/recording/${mbId}?fmt=json&inc=artists+releases+genres`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Chapel/1.0 (chapel@example.com)' } });
  const d = await r.json();

  const artist = (d['artist-credit'] || [])[0]?.name || null;
  const release = (d.releases || [])[0];
  const year = (d.date || release?.date || '').slice(0, 4);

  // Try to get cover art
  let coverUrl = null;
  if (release?.id) {
    try {
      const car = await fetch(`https://coverartarchive.org/release/${release.id}`, {
        headers: { 'User-Agent': 'Chapel/1.0 (chapel@example.com)' },
      });
      if (car.ok) {
        const cad = await car.json();
        coverUrl = cad.images?.[0]?.image || null;
      }
    } catch (_) {}
  }

  return {
    title: d.title,
    artist,
    album: release?.title || null,
    year: year ? Number(year) : null,
    coverUrl,
    genres: (d.genres || []).map(g => g.name),
    mbId: d.id,
    tags: (d.genres || []).map(g => g.name.toLowerCase()),
  };
}

// ─── PoetryDB (Poems) ───────────────────────────────────────────────────────

async function poemSearch(query) {
  // Search by title first, then by author if few results
  const results = [];
  try {
    const titleRes = await fetch(`https://poetrydb.org/title/${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': 'Chapel/1.0' },
    });
    if (titleRes.ok) {
      const data = await titleRes.json();
      if (Array.isArray(data)) {
        data.slice(0, 4).forEach(p => {
          results.push({
            id: `poem:${p.author}:${p.title}`,
            label: p.title,
            author: p.author,
            year: null,
            lineCount: p.linecount ? Number(p.linecount) : null,
          });
        });
      }
    }
  } catch (_) {}

  // Also search by author
  try {
    const authorRes = await fetch(`https://poetrydb.org/author/${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': 'Chapel/1.0' },
    });
    if (authorRes.ok) {
      const data = await authorRes.json();
      if (Array.isArray(data)) {
        data.slice(0, 4).forEach(p => {
          const id = `poem:${p.author}:${p.title}`;
          if (!results.some(r => r.id === id)) {
            results.push({
              id,
              label: p.title,
              author: p.author,
              year: null,
              lineCount: p.linecount ? Number(p.linecount) : null,
            });
          }
        });
      }
    }
  } catch (_) {}

  return results.slice(0, 6);
}

async function poemMetadata(poemId) {
  // poemId format: "poem:Author Name:Poem Title"
  const parts = poemId.split(':');
  if (parts.length < 3) return null;
  const author = parts[1];
  const title = parts.slice(2).join(':');

  try {
    const res = await fetch(`https://poetrydb.org/author,title/${encodeURIComponent(author)};${encodeURIComponent(title)}`, {
      headers: { 'User-Agent': 'Chapel/1.0' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;

    const poem = data[0];
    return {
      title: poem.title,
      author: poem.author,
      year: null,
      text: (poem.lines || []).join('\n'),
      lineCount: poem.linecount ? Number(poem.linecount) : null,
      tags: ['poetry', poem.author.toLowerCase()],
    };
  } catch (_) {
    return null;
  }
}

module.exports = {
  tmdbSearch, tmdbMetadata,
  bookSearch, bookMetadata,
  songSearch, songMetadata,
  poemSearch, poemMetadata,
};
