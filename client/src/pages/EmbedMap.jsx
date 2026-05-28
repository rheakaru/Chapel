import React from 'react';
import NodeMap from './NodeMap.jsx';

// Standalone embeddable constellation. Route: /embed/map
// Bare — no navbar. Iframe-friendly. Mobile-optimized: graph on top,
// compact filter strip below.
export default function EmbedMap() {
  return (
    <>
      <style>{`
        html, body, #root { height: 100%; margin: 0; }
      `}</style>
      <NodeMap embed={true} />
    </>
  );
}
