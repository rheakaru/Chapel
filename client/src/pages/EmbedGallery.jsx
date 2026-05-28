import React from 'react';
import Gallery from '../components/Gallery.jsx';

export default function EmbedGallery() {
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme') === 'light' || params.get('light') === '1' ? 'light' : 'dark';
  return <Gallery embed={true} theme={theme} />;
}
