import React from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../useAuth.js';

export default function Home() {
  const { canWrite } = useAuth();
  return (
    <div className="home-hero">
      <h1 className="home-title">Chapel</h1>
      <p className="home-subtitle">A sanctuary for the things that moved you.</p>

      <div className="home-viz">
        <div className="home-viz-label">Today's Window</div>
        <div
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: 900,
            height: 500,
            margin: '0.5rem auto 0',
            borderRadius: 4,
            overflow: 'hidden',
            border: '1px solid rgba(201,168,108,0.25)',
            background: '#0a0a0a',
          }}
        >
          <iframe
            src="/embed/daily"
            title="Today's Window"
            style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
            loading="lazy"
          />
        </div>
        <p className="home-viz-hint">A new window opens each day. Each one casts your constellation differently.</p>
      </div>

      <div className="home-actions">
        <Link to="/library" className="btn btn-primary">Enter your chapel</Link>
        {canWrite && <Link to="/library?add=1" className="btn btn-ghost">Light a node</Link>}
        <Link to="/map" className="btn btn-ghost">Your constellation</Link>
      </div>
    </div>
  );
}
