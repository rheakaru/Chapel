import React, { useEffect, useState } from 'react';

export default function CandleFlame({ title, onDone }) {
  const [phase, setPhase] = useState('in');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('hold'), 400);
    const t2 = setTimeout(() => setPhase('out'), 1900);
    const t3 = setTimeout(() => onDone?.(), 2500);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  return (
    <div className={`flame-overlay ${phase === 'out' ? 'flame-overlay-out' : ''}`}>
      <div className="flame-content">
        <div className="flame-svg-wrap">
          <svg viewBox="0 0 60 88" width="60" height="88" className="flame-svg">
            <defs>
              <radialGradient id="fg" cx="50%" cy="55%" r="50%">
                <stop offset="0%" stopColor="#fff7e0" />
                <stop offset="35%" stopColor="#e8c98a" />
                <stop offset="100%" stopColor="#c9a86c" stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse cx="30" cy="72" rx="16" ry="6" fill="rgba(201,168,108,0.12)" />
            <path
              className="flame-body"
              d="M30 6 C21 19 13 32 15 49 C17 61 23 69 30 71 C37 69 43 61 45 49 C47 32 39 19 30 6 Z"
              fill="url(#fg)"
            />
            <path
              className="flame-core"
              d="M30 26 C27 34 25 43 26.5 54 C27.5 60 29 64 30 65.5 C31 64 32.5 60 33.5 54 C35 43 33 34 30 26 Z"
              fill="#fff8ea"
              opacity="0.55"
            />
            <rect x="28.5" y="70" width="3" height="9" rx="1.5" fill="#3a2810" />
            <ellipse cx="30" cy="79" rx="9" ry="2.5" fill="#1a1008" opacity="0.6" />
          </svg>
        </div>
        <div className="flame-title">{title} — lit.</div>
      </div>
    </div>
  );
}
