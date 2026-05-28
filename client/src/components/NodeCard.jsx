import React from 'react';
import { Link } from 'react-router-dom';

const TYPE_ICONS = {
  artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝',
};

function subtitle(node) {
  switch (node.type) {
    case 'artwork': return node.artist || null;
    case 'book':    return node.author || null;
    case 'poem':    return node.author || null;
    case 'article': return node.author || node.sourceSiteName || null;
    case 'song':    return node.artist || null;
    case 'movie':   return node.director ? `dir. ${node.director}` : null;
    case 'tv':      return node.creator || null;
    case 'quote':   return node.author || null;
    default: return null;
  }
}

// Downsize Open Library cover URLs from -M to -S for thumbnails
function thumbUrl(url) {
  if (!url) return null;
  // Open Library: swap -M.jpg for -S.jpg
  if (url.includes('covers.openlibrary.org')) {
    return url.replace('-M.jpg', '-S.jpg');
  }
  // Google Books: use zoom=1 (smallest)
  if (url.includes('books.google.com')) {
    return url.replace(/zoom=\d/, 'zoom=1');
  }
  return url;
}

export default function NodeCard({ node }) {
  const rawCover = node.imageUrl || node.coverUrl || null;
  const cover = thumbUrl(rawCover);
  const sub = subtitle(node);

  return (
    <Link to={`/node/${node.id}`} className="node-card">
      <div className="node-card-cover">
        {node.type === 'quote'
          ? <div className="node-card-quote-text">{node.title}</div>
          : cover
            ? <img src={cover} alt="" loading="lazy" decoding="async" />
            : <div className="node-card-cover-placeholder">{TYPE_ICONS[node.type] || '○'}</div>
        }
        {/* Hover overlay with info */}
        <div className="node-card-overlay">
          <div className="node-card-overlay-type">{TYPE_ICONS[node.type]} {node.type}</div>
          <div className="node-card-overlay-title">{node.title}</div>
          {sub && <div className="node-card-overlay-sub">{sub}</div>}
        </div>
      </div>
    </Link>
  );
}
