import React from 'react';
import Shelf from '../components/Shelf.jsx';

// Standalone embeddable bookshelf. Route: /embed/shelf
// Bare — no navbar. Iframe-friendly.
export default function EmbedShelf() {
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme') === 'light' || params.get('light') === '1' ? 'light' : 'dark';
  return <Shelf embed={true} theme={theme} />;
}
