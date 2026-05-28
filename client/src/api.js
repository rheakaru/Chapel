import { getIdToken } from './firebase.js';

const BASE = '/api';

async function authHeaders() {
  const token = await getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function req(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(`${BASE}${path}`, opts);
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    if (r.status === 502) msg = 'Request timed out. Please try again.';
    throw new Error(msg);
  }
  return await r.json();
}

// Nodes
export const getNodes = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return req('GET', `/nodes${qs ? '?' + qs : ''}`);
};
export const getNode = (id) => req('GET', `/nodes/${id}`);
export const createNode = (body) => req('POST', '/nodes', body);
export const bulkCreateNodes = (body) => req('POST', '/nodes/bulk', body);
export const importCsvNodes = (body) => req('POST', '/nodes/import-csv', body);
export const fleshOutNode = (id) => req('POST', `/nodes/${id}/flesh-out`);
export const findYearsForNodes = (ids) => req('POST', '/nodes/find-years', { ids });
export const bulkCreateArtworks = (body) => req('POST', '/nodes/bulk-artwork', body);
export const extractIdeas = (id) => req('POST', `/nodes/${id}/extract-ideas`);
export const identifyArtwork = (id) => req('POST', `/nodes/${id}/identify-artwork`);
export const convertImage = (base64, mimeType) => req('POST', '/nodes/convert-image', { base64, mimeType });
export const fetchLinkMeta = (url) =>
  req('GET', `/search/link-meta?url=${encodeURIComponent(url)}`);
export const updateNode = (id, body) => req('PUT', `/nodes/${id}`, body);
export const deleteNode = (id) => req('DELETE', `/nodes/${id}`);
export const addConnection = (id, targetId, label) => req('POST', `/nodes/${id}/connections`, { targetId, label });
export const removeConnection = (id, targetId) => req('DELETE', `/nodes/${id}/connections/${targetId}`);
export const getRelatedNodes = (id) => req('GET', `/nodes/${id}/related`);
// Call the Cloud Function URL directly to bypass Firebase Hosting's 60s proxy timeout
async function directReq(path, body) {
  const r = await fetch(`https://us-central1-chapel-59b48.cloudfunctions.net/api/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    throw new Error(msg);
  }
  return await r.json();
}

export const extractArticle = (url) => directReq('/nodes/extract-article', { url });
export const extractPdf = (base64, filename) => directReq('/nodes/extract-pdf', { base64, filename });
export const fetchFeed = (url, source) => req('POST', '/nodes/fetch-feed', { url, source });
export const fetchArena = (slug, token) => req('POST', '/nodes/fetch-arena', { slug, token });
export const importArenaBlock = (block) => directReq('/nodes/import-arena-block', { block });
export const uploadArtworkImage = (id, base64, mimeType) =>
  req('POST', `/nodes/${id}/image`, { base64, mimeType });

// Search
export const autocomplete = (type, q) =>
  req('GET', `/search/autocomplete?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`);
export const fetchMetadata = (type, id) =>
  req('GET', `/search/metadata?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`);

// Visualizations
export const getTodayVisualization = () => req('GET', '/visualizations/today');
export const getSavedVisualizations = () => req('GET', '/visualizations/saved');
export const saveVisualization = (prompt, spec) => req('POST', '/visualizations/save', { prompt, spec });
export const deleteSavedVisualization = (id) => req('DELETE', `/visualizations/saved/${id}`);
// Call the Cloud Function URL directly to bypass Firebase Hosting's 60s proxy timeout
export const generateVisualization = async (prompt) => {
  const r = await fetch('https://us-central1-chapel-59b48.cloudfunctions.net/api/api/visualizations/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ prompt }),
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    throw new Error(msg);
  }
  return await r.json();
};

// Conversations (Connect page)
export const getConversations = () => req('GET', '/conversations');
export const saveConversation = (body) => req('POST', '/conversations/save', body);
export const deleteConversation = (id) => req('DELETE', `/conversations/${id}`);
export const generateConversationVisual = (body) => directReq('/conversations/generate', body);
export const expandConversationAngle = (nodeId, angle) => directReq('/conversations/expand-angle', { nodeId, angle });

// Pictorials (sentence-with-works)
export const getSavedPictorials = () => req('GET', '/pictorials/saved');
export const getSavedPictorial = (id) => req('GET', `/pictorials/saved/${id}`);
export const savePictorial = (prompt, spec) => req('POST', '/pictorials/save', { prompt, spec });
export const deleteSavedPictorial = (id) => req('DELETE', `/pictorials/saved/${id}`);
// Direct call to bypass 60s hosting proxy timeout (Claude can be slow)
export const generatePictorial = async (prompt) => {
  const r = await fetch('https://us-central1-chapel-59b48.cloudfunctions.net/api/api/pictorials/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ prompt }),
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    throw new Error(msg);
  }
  return await r.json();
};

// Jigsaws
export const getSavedJigsaws = () => req('GET', '/jigsaws/saved');
export const getSavedJigsaw = (id) => req('GET', `/jigsaws/saved/${id}`);
export const saveJigsaw = (prompt, spec, name) => req('POST', '/jigsaws/save', { prompt, spec, name });
export const deleteSavedJigsaw = (id) => req('DELETE', `/jigsaws/saved/${id}`);
export const generateJigsaw = async (prompt, count) => {
  const r = await fetch('https://us-central1-chapel-59b48.cloudfunctions.net/api/api/jigsaws/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ prompt, count }),
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    throw new Error(msg);
  }
  return await r.json();
};

// Lineages
export const getLineage = (nodeId) => req('GET', `/lineages/${nodeId}`);
export const generateLineageForNode = async (nodeId) => {
  const r = await fetch(`https://us-central1-chapel-59b48.cloudfunctions.net/api/api/lineages/${nodeId}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const data = await r.json(); msg = data.error || msg; } catch (_) {}
    if (r.status === 401 || r.status === 403) msg = 'Sign in required to do that.';
    throw new Error(msg);
  }
  return await r.json();
};
export const clearLineage = (nodeId) => req('DELETE', `/lineages/${nodeId}`);

// Essays (Living Essay)
export const getEssays = () => req('GET', '/essays');
export const getEssay = (id) => req('GET', `/essays/${id}`);
export const getPublicEssay = (id) => req('GET', `/essays/${id}/public`);
export const saveEssay = (body) => req('POST', '/essays/save', body);
export const deleteEssay = (id) => req('DELETE', `/essays/${id}`);
export const getEssayStats = (id) => req('GET', `/essays/${id}/stats`);
