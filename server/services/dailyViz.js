const { db, admin } = require('./db');
const { generateVisualization } = require('./claude');

const NODES = 'nodes';
const DAILY = 'daily_visualizations';

const DAILY_WORD_POOL = [
  // colors
  'red', 'blue', 'green', 'yellow', 'black', 'white', 'gold', 'silver', 'orange', 'purple', 'pink',
  // feelings
  'love', 'grief', 'joy', 'longing', 'loneliness', 'wonder', 'fear', 'hope', 'desire', 'shame',
  'tenderness', 'anger', 'envy', 'awe', 'melancholy', 'nostalgia', 'doubt', 'faith',
  // nature / elements
  'water', 'fire', 'earth', 'air', 'moon', 'sun', 'star', 'river', 'ocean', 'mountain', 'forest',
  'rain', 'snow', 'wind', 'stone', 'tree', 'flower', 'bird', 'shadow', 'light',
  // time / states
  'morning', 'night', 'dream', 'memory', 'silence', 'distance', 'home', 'exile', 'mother',
  'father', 'child', 'friend', 'stranger', 'city', 'room', 'window', 'door', 'mirror', 'map',
  'hunger', 'thirst', 'sleep', 'death', 'birth', 'time', 'body', 'hand', 'voice', 'breath',
  // abstract
  'solitude', 'freedom', 'beauty', 'truth', 'power', 'change', 'return', 'departure', 'border',
  'ghost', 'god', 'prayer', 'song', 'story', 'secret', 'gift', 'wound',
];

function pickDailyWords(seedDate) {
  let h = 0;
  for (let i = 0; i < seedDate.length; i++) h = (h * 31 + seedDate.charCodeAt(i)) >>> 0;
  const rand = () => {
    h = (h * 1664525 + 1013904223) >>> 0;
    return h / 0xffffffff;
  };
  const arr = [...DAILY_WORD_POOL];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function buildVisualizationForPrompt(prompt) {
  const snap = await db.collection(NODES).orderBy('createdAt', 'desc').limit(1000).get();
  const nodes = snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id, type: data.type, title: data.title,
      author: data.author || null, artist: data.artist || null,
      director: data.director || null, creator: data.creator || null,
      year: data.year || null, rating: data.rating || null,
      tags: data.tags || [], ideas: data.ideas || [],
      country: data.country || null, genres: data.genres || [],
      coverUrl: data.coverUrl || null, imageUrl: data.imageUrl || null,
    };
  });
  const nodeMap = {};
  nodes.forEach(n => { nodeMap[n.id] = n; });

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
  const candidates = scored.slice(0, 60).map(s => s.node);

  const spec = await generateVisualization(prompt, candidates);

  const enrichedNodes = (spec.nodeIds || [])
    .filter(sn => nodeMap[sn.id])
    .map(sn => {
      const real = nodeMap[sn.id];
      return {
        id: real.id, type: real.type, title: real.title,
        author: real.author || real.artist || real.director || real.creator || null,
        year: real.year || null, tags: real.tags || [],
        coverUrl: real.coverUrl || null, imageUrl: real.imageUrl || null,
        rating: real.rating || null, reason: sn.reason || null,
      };
    });
  const validIds = new Set(enrichedNodes.map(n => n.id));
  const connections = (spec.connections || []).filter(c => validIds.has(c.from) && validIds.has(c.to));

  return {
    title: spec.title || prompt,
    subtitle: spec.subtitle || null,
    nodes: enrichedNodes,
    connections,
  };
}

async function getOrCreateDailyViz({ date, force = false } = {}) {
  const today = date || new Date().toISOString().slice(0, 10);
  const docRef = db.collection(DAILY).doc(today);

  if (!force) {
    const cached = await docRef.get();
    if (cached.exists) {
      return { date: today, ...cached.data() };
    }
  }

  const words = pickDailyWords(today);
  const maxAttempts = Math.min(10, words.length);
  let chosen = null;
  const attempted = [];
  for (let i = 0; i < maxAttempts; i++) {
    const word = words[i];
    attempted.push(word);
    try {
      const spec = await buildVisualizationForPrompt(word);
      if ((spec.nodes || []).length >= 3) {
        chosen = { word, spec };
        break;
      }
    } catch (e) {
      console.warn(`daily viz attempt "${word}" failed:`, e.message);
    }
  }

  if (!chosen) {
    return { date: today, attempted, spec: null };
  }

  const payload = {
    word: chosen.word,
    spec: chosen.spec,
    attempted,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  await docRef.set(payload);
  return { date: today, ...payload };
}

module.exports = {
  DAILY_WORD_POOL,
  pickDailyWords,
  buildVisualizationForPrompt,
  getOrCreateDailyViz,
};
