const Anthropic = require('@anthropic-ai/sdk');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = 'claude-sonnet-4-6';

const isPlaceholder = !ANTHROPIC_API_KEY || ANTHROPIC_API_KEY === 'your-anthropic-api-key-here';

let client;
if (!isPlaceholder) {
  client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
}

/**
 * Identify an artwork from a base64-encoded image using Claude Vision.
 * Returns structured metadata.
 */
async function identifyArtwork(base64Image, mimeType = 'image/jpeg') {
  if (isPlaceholder) {
    return {
      title: 'Unknown Artwork',
      artist: 'Unknown Artist',
      year: null,
      medium: 'Oil on canvas',
      movement: 'Unknown',
      period: 'Unknown',
      museum: null,
      tags: ['art', 'painting'],
    };
  }

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: mimeType, data: base64Image },
        },
        {
          type: 'text',
          text: `Identify this artwork. Return JSON only with these fields (use null for unknown):
{
  "title": "...",
  "artist": "...",
  "year": 1889,
  "medium": "Oil on canvas",
  "movement": "Post-Impressionism",
  "period": "19th century",
  "museum": "Museum of Modern Art, New York",
  "tags": ["impressionism", "landscape", "night"]
}
No preamble, just JSON.`,
        },
      ],
    }],
  });

  const text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}

/**
 * Extract tags from a node's metadata and rich text notes.
 */
async function extractTags(type, metadata, notesText) {
  if (isPlaceholder) {
    return ['placeholder', type];
  }

  const context = JSON.stringify({ type, ...metadata, notes: notesText?.slice(0, 500) });

  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 128,
    messages: [{
      role: 'user',
      content: `Given this node's data, return 5-10 relevant tags as a JSON array of lowercase strings. Focus on themes, genres, movements, moods, and concepts — not just the title or artist name.

Data: ${context}

Return only a JSON array. Example: ["impressionism","melancholy","19th-century","light","paris"]`,
    }],
  });

  const text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}

/**
 * Generate a daily visualization concept for admin use.
 */
async function generateVisualizationConcept(nodesSample) {
  if (isPlaceholder) {
    return {
      title: 'Today\'s Constellation',
      description: 'A sample visualization concept.',
      theme: 'connection',
    };
  }

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 300,
    messages: [{
      role: 'user',
      content: `You are curating a daily visualization for a personal art/knowledge library called Chapel. Here is a sample of the nodes in the library:

${JSON.stringify(nodesSample, null, 2)}

Suggest a visualization concept that reveals an interesting connection, pattern, or theme across these works. Return JSON:
{
  "title": "evocative title for today's visualization",
  "description": "2-3 sentences explaining what this visualization shows and why it's interesting",
  "theme": "single word theme (e.g. melancholy, rebellion, color, time)"
}`,
    }],
  });

  const text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}

/**
 * Extract underlying ideas and themes from a node's notes.
 * Returns conceptual ideas that can connect across different works,
 * not just surface-level phrases.
 */
async function extractIdeas(type, title, author, notes) {
  if (isPlaceholder) {
    return ['identity', 'memory', 'belonging'];
  }

  if (!notes || notes.replace(/<[^>]+>/g, '').trim().length < 20) {
    return [];
  }

  const plainNotes = notes.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: `You are analyzing personal notes written about a ${type}${title ? ` called "${title}"` : ''}${author ? ` by ${author}` : ''}.

These are someone's personal reflections — what the work meant to them, how it made them feel, what it made them think about.

Notes:
"${plainNotes}"

Extract the underlying IDEAS and THEMES from these notes. Not surface phrases or keywords — the deeper concepts, questions, tensions, and observations the person is grappling with. These should be ideas that could plausibly connect this ${type} to other works in their library.

Good examples of ideas: "the weight of inherited identity", "love as a destabilizing force", "California as emotional landscape", "the economics of desire", "truth of feeling vs truth of fact", "art as a mirror for the self", "nostalgia as both comfort and trap"

Bad examples (too surface): "good book", "well written", "read in college", "funny"

Return a JSON array of 3-8 idea strings. Each idea should be a concise noun phrase (2-6 words), lowercase. Return only the JSON array, no preamble.`,
    }],
  });

  const text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}

/**
 * Given a prompt, select relevant nodes from the library and explain why.
 * Returns { title, subtitle, nodeIds: [{ id, reason }], connections: [{ from, to, label }] }
 */
async function generateVisualization(prompt, nodes) {
  if (isPlaceholder) {
    return {
      title: prompt,
      subtitle: 'Sample visualization',
      nodeIds: nodes.slice(0, 5).map(n => ({ id: n.id, reason: 'sample' })),
      connections: [],
    };
  }

  // Filter out unidentified shells
  const usefulNodes = nodes.filter(n =>
    n.title && n.title !== 'Unidentified artwork' && n.title !== 'Identifying…'
  );
  const nodeLines = usefulNodes.map(n => {
    const creator = n.author || n.artist || n.director || n.creator || '';
    const tags = (n.tags || []).slice(0, 3).join(',');
    const ideas = (n.ideas || []).slice(0, 2).join(',');
    return `${n.id}|${n.type}|${n.title}|${creator}|${n.year || ''}|${tags}|${ideas}`;
  }).join('\n');

  const systemPrompt = `You curate a personal art/knowledge library called Chapel. The user gives a prompt — a theme, question, quote, or concept. You select the most relevant works from their library and explain why each was chosen, and how pairs of works connect to each other through the lens of this prompt.

Data format: id|type|title|creator|year|tags|ideas

Return a JSON object:
{
  "title": "Evocative title for this collection",
  "subtitle": "1-2 sentence explanation of the theme",
  "nodeIds": [
    { "id": "real_node_id", "reason": "Why this work belongs here (short, poetic)" }
  ],
  "connections": [
    { "from": "id1", "to": "id2", "label": "what connects them" }
  ]
}

RULES:
- Use ONLY real IDs from the data. Never invent IDs.
- Select 8-20 genuinely relevant works. Fewer is better — be selective.
- Keep reasons SHORT: max 8 words each.
- Keep connection labels SHORT: max 4 words each.
- Max 10 connections.
- Title should be evocative and poetic, not literal.
- Return ONLY valid JSON, no markdown fences, no preamble.
- Keep the ENTIRE response under 1500 tokens.`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `Prompt: "${prompt}"

Library (${usefulNodes.length} works):
${nodeLines}`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');

  // If JSON was truncated, try to repair by closing arrays/objects
  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    // Find last complete nodeId entry or connection entry, close the arrays
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace > 0) {
      text = text.slice(0, lastBrace + 1);
      // Count open brackets to close them
      const opens = (text.match(/\[/g) || []).length;
      const closes = (text.match(/\]/g) || []).length;
      for (let i = 0; i < opens - closes; i++) text += ']';
      const openBraces = (text.match(/\{/g) || []).length;
      const closeBraces = (text.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) text += '}';
    }
  }

  return JSON.parse(text);
}

/**
 * Extract ideas, quotes, and tags from an article or document's text.
 * Returns { ideas: [], quotes: [], tags: [], summary }.
 */
async function extractArticleContent(title, author, text) {
  if (isPlaceholder) {
    return {
      ideas: ['placeholder idea'],
      quotes: [],
      tags: ['article'],
      summary: 'Placeholder summary.',
    };
  }

  const truncated = text.slice(0, 20000);
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 1500,
    messages: [{
      role: 'user',
      content: `You are analyzing an article${title ? ` titled "${title}"` : ''}${author ? ` by ${author}` : ''}.

Article text:
"""
${truncated}
"""

Extract from this article and return as JSON:
{
  "summary": "1-2 sentence summary of the article's main argument",
  "ideas": ["3-8 underlying ideas or themes as short noun phrases, lowercase"],
  "quotes": ["2-5 memorable quotes verbatim from the article, max 40 words each"],
  "tags": ["5-10 concise topical tags, lowercase"]
}

Rules:
- Ideas should be conceptual themes, not surface-level words. Examples: "the weight of inherited silence", "care as political resistance"
- Quotes must be exact substrings from the text above
- Tags are broad topical categories (e.g. "feminism", "tech criticism", "grief")
- Return ONLY valid JSON, no markdown fences, no preamble.`,
    }],
  });

  const out = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(out);
}

/**
 * Given a user-written "angle" on a specific node (their take on how it
 * relates to a conversation topic), return suggested tags and quotes that
 * could be committed back to that node's profile.
 */
async function expandConversationAngle(angle, node) {
  if (isPlaceholder) {
    return {
      suggestedTags: ['placeholder'],
      suggestedQuotes: [],
      summary: 'Placeholder summary.',
    };
  }

  const sourceText = [
    node.notes ? node.notes.replace(/<[^>]+>/g, ' ').trim() : '',
    node.description || '',
    (node.quotes || []).join('\n'),
  ].filter(Boolean).join('\n\n').slice(0, 6000);

  const existingTags = (node.tags || []).slice(0, 20).join(', ');

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 600,
    messages: [{
      role: 'user',
      content: `A person is putting this ${node.type} into a conversation with other works. They've written this angle/perspective on it:

"${angle}"

The ${node.type} is "${node.title}"${node.author ? ` by ${node.author}` : ''}${node.artist ? ` by ${node.artist}` : ''}.

${sourceText ? `Existing text/notes about this work:\n"""\n${sourceText}\n"""\n` : ''}
${existingTags ? `Existing tags: ${existingTags}` : ''}

Return JSON:
{
  "suggestedTags": ["3-5 short lowercase tag phrases capturing the angle — don't duplicate existing tags"],
  "suggestedQuotes": ["up to 2 EXACT verbatim quotes from the existing text above that support this angle. Only include quotes that literally appear in the source text. If nothing fits, return []."],
  "summary": "one poetic sentence naming what this work says about the angle"
}

Return ONLY valid JSON, no markdown fences.`,
    }],
  });

  const text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}

/**
 * Given a conversation topic and a set of participating nodes (each with
 * the user's written angle), return a static visual spec for a canvas
 * renderer. This is NOT a force graph — Claude picks exact positions.
 */
async function generateConversationVisual(topic, participants, userEssay) {
  if (isPlaceholder) {
    return {
      title: topic,
      subtitle: 'Placeholder conversation',
      layout: 'dialogue',
      nodes: participants.map((p, i) => ({
        id: p.id,
        x: 0.5 + 0.3 * Math.cos(i * Math.PI * 2 / Math.max(1, participants.length)),
        y: 0.5 + 0.3 * Math.sin(i * Math.PI * 2 / Math.max(1, participants.length)),
        size: 1,
        line: p.angle || p.title,
      })),
      edges: [],
      annotations: [],
    };
  }

  const participantLines = participants.map(p => {
    const creator = p.author || p.artist || p.director || p.creator || '';
    const tags = (p.tags || []).slice(0, 5).join(',');
    const ideas = (p.ideas || []).slice(0, 3).join(',');
    const angle = (p.angle || '').replace(/\n+/g, ' ').slice(0, 300);
    return `${p.id}|${p.type}|${p.title}|${creator}|${tags}|${ideas}|ANGLE: ${angle}`;
  }).join('\n');

  const systemPrompt = `You design static "visual essays" — not force graphs, but fixed-position canvas layouts that show how a set of works speak to each other about a single topic.

The user has hand-picked a small group of works (books, poems, paintings, articles, quotes) and written their own "angle" on each one. You arrange these as a visual.

Pick ONE of these layouts based on what fits the topic and the angles best:

- "dialogue": arrange the works in a rough circle or arc as if they are characters in a play, each speaking one poetic line about the topic. The topic text sits at the center. Best when the works are clearly "talking past" each other or "responding" to each other.

- "map": position works on a 2D conceptual spectrum — could be emotional (interior <-> exterior), temporal, geographic, or any axis that illuminates the topic. Use annotations to label the axes or regions. Best when works cluster along a dimension.

- "concept-map": scatter works with labeled edges showing relationships. Best when the works form a network of influences, contrasts, or shared threads.

Return a JSON object:
{
  "title": "evocative title for this conversation (max 60 chars)",
  "subtitle": "1 sentence framing the conversation (max 140 chars)",
  "layout": "dialogue|map|concept-map",
  "nodes": [
    {
      "id": "real_node_id",
      "x": 0.35, "y": 0.4,
      "size": 1.0,
      "line": "one poetic line this work contributes (max 120 chars) — draw from the user's angle or the work itself"
    }
  ],
  "edges": [
    { "from": "id1", "to": "id2", "label": "what connects them (max 4 words)", "style": "solid|dashed|dotted" }
  ],
  "annotations": [
    { "x": 0.5, "y": 0.05, "text": "thematic label, axis name, or note (max 60 chars)", "style": "title|note|emphasis" }
  ]
}

RULES:
- Use ONLY real node IDs from the data.
- All x,y positions are normalized 0-1 (0=left/top, 1=right/bottom).
- Keep a 0.05-0.95 safe margin.
- Minimum 0.12 spacing between nodes so labels don't overlap.
- For dialogue layout: reserve the center area (0.4-0.6 in both x and y) for the topic text annotation.
- For map layout: use annotations to label the axes at the edges.
- Max 8 edges total. Only meaningful relationships, not "same type".
- Lines should be poetic and specific — not generic descriptions.
- Return ONLY valid JSON, no markdown fences, no preamble.
- Keep the ENTIRE response under 1500 tokens.`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `Topic: "${topic}"

${userEssay ? `User's own writing on how these works fit together:\n"""\n${userEssay.slice(0, 3000)}\n"""\n` : ''}
Participating works (${participants.length}):
${participantLines}

Design the visual.`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');

  // Truncation recovery (same pattern as generateVisualization)
  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace > 0) {
      text = text.slice(0, lastBrace + 1);
      const opens = (text.match(/\[/g) || []).length;
      const closes = (text.match(/\]/g) || []).length;
      for (let i = 0; i < opens - closes; i++) text += ']';
      const openBraces = (text.match(/\{/g) || []).length;
      const closeBraces = (text.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) text += '}';
    }
  }

  return JSON.parse(text);
}

/**
 * Generate a "pictorial" — a sentence/phrase that uses works as visual punctuation.
 * Output is a token stream alternating words and works, like the "(In No Particular Order)"
 * Dutch Design Week poster where photos sit inside the parens.
 * Returns { title, subtitle, tokens: [{type:'word', text} | {type:'work', id, size}] }.
 */
async function generatePictorial(prompt, nodes) {
  if (isPlaceholder) {
    return {
      title: prompt,
      subtitle: 'Sample pictorial',
      tokens: [
        { type: 'word', text: 'When' },
        { type: 'work', id: nodes[0]?.id, size: 'md' },
        { type: 'word', text: 'speaks,' },
        { type: 'work', id: nodes[1]?.id, size: 'lg' },
        { type: 'word', text: 'listens.' },
      ].filter(t => t.type !== 'work' || t.id),
    };
  }

  const usefulNodes = nodes.filter(n =>
    n.title && n.title !== 'Unidentified artwork' && n.title !== 'Identifying…'
  );
  const nodeLines = usefulNodes.map(n => {
    const creator = n.author || n.artist || n.director || n.creator || '';
    const tags = (n.tags || []).slice(0, 3).join(',');
    const ideas = (n.ideas || []).slice(0, 2).join(',');
    return `${n.id}|${n.type}|${n.title}|${creator}|${n.year || ''}|${tags}|${ideas}`;
  }).join('\n');

  const systemPrompt = `You curate a personal art/knowledge library called Chapel. The user gives a prompt — a theme, question, quote, or concept. You write a SHORT, READABLE PARAGRAPH (3-4 complete sentences) about that theme, and embed works from their library NEXT TO the specific keyword each work embodies. The works are visual companions to the language — like marginalia, or like a child's picture-book where the illustration sits right beside the word it pictures.

The paragraph should READ AS PROSE if you ignored the works entirely. Each work should sit immediately after the noun, image, or concept it represents inside the sentence — never replacing the word, always accompanying it.

Data format: id|type|title|creator|year|tags|ideas

Return a JSON object:
{
  "title": "Evocative title for this composition",
  "subtitle": "1 sentence framing the theme",
  "tokens": [
    { "type": "word", "text": "At" },
    { "type": "word", "text": "dusk," },
    { "type": "work", "id": "real_node_id", "size": "md" },
    { "type": "word", "text": "the" },
    { "type": "word", "text": "city" },
    { "type": "work", "id": "real_node_id", "size": "lg" },
    { "type": "word", "text": "softens." }
  ]
}

RULES:
- Use ONLY real IDs from the data. Never invent IDs.
- Write 3-4 complete sentences that flow as a coherent paragraph and actually mean something — readable English, not collage poetry.
- Pick 4-10 works. Each work embeds RIGHT AFTER the specific word/concept it embodies. If the sentence says "the river rose," the work for a river painting goes right after "river".
- The placement matters: work tokens illustrate the preceding word. Don't drop works in random positions.
- Punctuation attaches to the word it follows (e.g. "dusk,", "softens."). Each sentence ends with "." or "?" or "!".
- Sizes: "sm" (small detail), "md" (default), "lg" (focal point). Vary for visual rhythm — usually 1-2 large per pictorial, rest medium/small.
- Title should be evocative and poetic, not literal.
- Subtitle should explain the connection in 1 plain sentence.
- Return ONLY valid JSON, no markdown fences, no preamble.
- Keep the ENTIRE response under 1500 tokens.`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `Prompt: "${prompt}"

Library (${usefulNodes.length} works):
${nodeLines}`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');

  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace > 0) {
      text = text.slice(0, lastBrace + 1);
      const opens = (text.match(/\[/g) || []).length;
      const closes = (text.match(/\]/g) || []).length;
      for (let i = 0; i < opens - closes; i++) text += ']';
      const openBraces = (text.match(/\{/g) || []).length;
      const closeBraces = (text.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) text += '}';
    }
  }

  return JSON.parse(text);
}

/**
 * Generate a "jigsaw" — pick N works (optionally filtered by a prompt) and assign each
 * a single short keyword that captures its essence. The keyword goes on the front of
 * each puzzle piece; the work's cover is revealed on flip.
 * Returns { title, subtitle, pieces: [{id, keyword}] }.
 */
async function generateJigsaw(prompt, nodes, count = 12) {
  if (isPlaceholder) {
    return {
      title: prompt || 'A jigsaw',
      subtitle: 'Sample',
      pieces: nodes.slice(0, count).map(n => ({ id: n.id, keyword: (n.title || '').split(' ')[0]?.toUpperCase() || 'WORK' })),
    };
  }

  const usefulNodes = nodes.filter(n =>
    n.title && n.title !== 'Unidentified artwork' && n.title !== 'Identifying…'
  );
  const nodeLines = usefulNodes.map(n => {
    const creator = n.author || n.artist || n.director || n.creator || '';
    const tags = (n.tags || []).slice(0, 3).join(',');
    const ideas = (n.ideas || []).slice(0, 2).join(',');
    return `${n.id}|${n.type}|${n.title}|${creator}|${n.year || ''}|${tags}|${ideas}`;
  }).join('\n');

  const themed = (prompt && prompt.trim().length >= 3) ? prompt.trim() : null;

  const systemPrompt = `You curate a personal art/knowledge library called Chapel and you build a JIGSAW PUZZLE: a set of works hidden under one-word clues. The user will play a guessing game — they read the keyword and try to name the work. So the keyword must be a real CLUE.

${themed
  ? `The user gives a theme. Pick works that DIRECTLY engage with the theme — better to return fewer strong picks than fill the slot with works that only loosely fit. If the work doesn't really speak to the theme, leave it out.`
  : `The user wants a varied jigsaw. Pick a diverse, surprising selection across types, eras, and moods.`
}

For each picked work, write ONE keyword (1-2 words, UPPERCASE) that captures the WORK's most distinctive aspect AS IT RELATES TO THE THEME${themed ? '' : ' or its strongest evocative quality'}. Good keywords:
- Name a specific image, motif, mood, or idea inside the work — not the title or creator
- Are concrete enough that someone who knows the work would recognise it
- Are evocative enough that someone who doesn't know it would still feel something
${themed ? `- Bind the work to the theme. Theme "${themed}" → keyword should illuminate WHY this work belongs to that theme.` : ''}

Examples:
- Magritte, "The Lovers" + theme "love" → keyword "VEIL" (not "PAINTING")
- Bergman, "Persona" + theme "identity" → keyword "TWO FACES"
- Larkin, "Aubade" + theme "mortality" → keyword "FOUR A.M."
- A Hokusai wave painting → keyword "THE WAVE" or "FOAM"

Data format: id|type|title|creator|year|tags|ideas

Return a JSON object:
{
  "title": "Evocative title for this jigsaw",
  "subtitle": "1 sentence framing the selection",
  "pieces": [
    { "id": "real_node_id", "keyword": "VEIL" }
  ]
}

RULES:
- Use ONLY real IDs from the data. Never invent IDs.
- Pick UP TO ${count} works (fewer if the theme is narrow). Quality > quantity.
- Keywords: 1-2 words, UPPERCASE, no quotes, no punctuation. Never just "LOVE" or "DEATH" — be specific to the work.
- Title evocative and poetic, not literal.
- Return ONLY valid JSON, no markdown fences, no preamble.
- Keep ENTIRE response under 1500 tokens.`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `${themed ? `Theme: "${themed}"\n\n` : ''}Library (${usefulNodes.length} works):
${nodeLines}`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace > 0) {
      text = text.slice(0, lastBrace + 1);
      const opens = (text.match(/\[/g) || []).length;
      const closes = (text.match(/\]/g) || []).length;
      for (let i = 0; i < opens - closes; i++) text += ']';
      const openBraces = (text.match(/\{/g) || []).length;
      const closeBraces = (text.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) text += '}';
    }
  }
  return JSON.parse(text);
}

/**
 * Generate a "lineage" for a chosen work — its intellectual ancestors and descendants
 * drawn from world art/literary/film history. NOT limited to the user's library.
 * The server cross-references results against the library afterwards.
 * Returns { ancestors: [{title, creator, year, type, reason}], descendants: [...] }.
 */
async function generateLineage(work) {
  if (isPlaceholder) {
    return {
      ancestors: [
        { title: 'Sample ancestor', creator: 'Someone', year: '1900', type: 'book', reason: 'sample' },
      ],
      descendants: [
        { title: 'Sample descendant', creator: 'Someone Else', year: '2000', type: 'book', reason: 'sample' },
      ],
    };
  }

  const workCreator = work.author || work.artist || work.director || work.creator || '';
  const workLine = `${work.type}: "${work.title}"${workCreator ? ' by ' + workCreator : ''}${work.year ? ' (' + work.year + ')' : ''}`;

  const systemPrompt = `You are a knowledgeable curator of intellectual and artistic history. Given a chosen work, you trace its LINEAGE through world culture — which earlier works plausibly influenced it (ancestors), and which later works it plausibly influenced (descendants). Draw from the entire history of art, literature, film, music, philosophy, and culture — NOT from any local library.

This is for a reader/viewer who wants to discover what to read or see next, and to understand where a work sits in intellectual history. So:
- Pick CONCRETE, NAMED works — real titles by real creators with real years.
- Mix mediums where natural: a novel might have a film descendant, a painting might have a poem ancestor.
- Span eras. The ancestors should not all be from the immediately preceding decade.
- Be strict: only assert a connection you can defend (formal influence, direct citation, school of thought, declared admiration, parallel innovation, documented adaptation). Never just "similar mood".
- A work must NOT appear in both ancestors and descendants — pick one branch.

Return a JSON object:
{
  "ancestors": [
    {
      "title": "Real title",
      "creator": "Real creator",
      "year": "1923",
      "type": "book|poem|article|song|movie|tv|artwork|quote",
      "reason": "Specific link to the chosen work, max 18 words"
    }
  ],
  "descendants": [...same shape...]
}

RULES:
- Up to 5 ancestors, up to 5 descendants. Fewer is better than padded.
- Ancestors must be EARLIER than the chosen work; descendants LATER.
- Reasons name the specific link — formal, thematic, school, citation, adaptation. Avoid "similar mood" or "vibes".
- Type must be one of: book, poem, article, song, movie, tv, artwork, quote.
- Return ONLY valid JSON, no markdown fences, no preamble.
- Keep response under 1200 tokens.`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 1500,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `Chosen work: ${workLine}`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace > 0) {
      text = text.slice(0, lastBrace + 1);
      const opens = (text.match(/\[/g) || []).length;
      const closes = (text.match(/\]/g) || []).length;
      for (let i = 0; i < opens - closes; i++) text += ']';
      const openBraces = (text.match(/\{/g) || []).length;
      const closeBraces = (text.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) text += '}';
    }
  }
  return JSON.parse(text);
}

/**
 * Find publication / creation years for a batch of works.
 * Input: array of { id, type, title, creator } (creator is best-of author/artist/etc.)
 * Returns: { [id]: "1923" | null }
 */
async function findYears(works) {
  if (isPlaceholder) {
    const out = {};
    works.forEach(w => { out[w.id] = null; });
    return out;
  }
  if (!works.length) return {};

  const lines = works.map(w =>
    `${w.id}|${w.type || ''}|${(w.title || '').replace(/\|/g, ' ')}|${(w.creator || '').replace(/\|/g, ' ')}`
  ).join('\n');

  const systemPrompt = `You are a reference librarian. Given a list of works (id|type|title|creator), return the year each was created or first published.

Conventions:
- Books / poems / articles: first publication year.
- Paintings / artworks / sculptures: completion year. If a range is widely cited (e.g. 1907-1908), return the start year.
- Films / TV: original theatrical or broadcast release year. For TV series, the year of first airing.
- Songs: original release year of the recording most associated with this title and artist.
- Quotes: year the quote first appeared in print, or the year of the work it's from.

BE CONFIDENT. For any work that is famous, canonical, or widely-known — give the year. You are an expert; treat this like a reference quiz where the answer is on the tip of your tongue. "Pride and Prejudice" → 1813. "The Great Gatsby" → 1925. "The Persistence of Memory" → 1931. Don't second-guess yourself on works you clearly know.

Return null ONLY when:
- The title is genuinely too obscure or generic for you to identify the specific work, OR
- The title plus creator together don't uniquely identify a single dateable work.

Return ONLY a single JSON object mapping each id to a 4-digit year string (in quotes) or null (no quotes). No markdown, no preamble, no commentary.

Example output:
{"abc123":"1813","def456":"1925","ghi789":null,"jkl012":"1599"}`;

  // Output JSON is ~30-50 tokens per entry once Claude includes whitespace and string formatting.
  // Allocate generously so we never truncate mid-response.
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: Math.min(8000, 300 + works.length * 60),
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: `Works (${works.length}):\n${lines}`,
    }],
  });

  let text = message.content[0].text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');

  // Recover from truncation. Strategy: find the last full key:value pair, then close.
  if (message.stop_reason === 'max_tokens' || !text.endsWith('}')) {
    console.warn(`findYears: response truncated (stop_reason=${message.stop_reason}, len=${text.length}, batch=${works.length})`);
    // Strip trailing partial pair: cut at last comma, then close with }
    const lastComma = text.lastIndexOf(',');
    if (lastComma > 0 && !text.endsWith('}')) {
      text = text.slice(0, lastComma) + '}';
    } else if (!text.endsWith('}')) {
      text += '}';
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    console.warn(`findYears: JSON parse failed, returning empty. err=${e.message}, text head=${text.slice(0, 200)}`);
    return {};
  }
  // Validate values: each must be null or a 3-4 digit numeric string
  const cleaned = {};
  for (const [id, val] of Object.entries(parsed)) {
    if (val == null) { cleaned[id] = null; continue; }
    const m = String(val).match(/-?\d{3,4}/);
    cleaned[id] = m ? m[0] : null;
  }
  return cleaned;
}

module.exports = { identifyArtwork, extractTags, generateVisualizationConcept, extractIdeas, generateVisualization, extractArticleContent, expandConversationAngle, generateConversationVisual, generatePictorial, generateJigsaw, generateLineage, findYears };
