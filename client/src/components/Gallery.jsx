import React, { useEffect, useState, useRef, useMemo } from 'react';

// Gallery wall — ornate-framed artworks arranged like a salon hang.
// Used by /gallery (in-app) and /embed/gallery (iframe).

const ART_URL = '/api/nodes?type=artwork&slim=1&limit=1000';
const CHAPEL_ORIGIN = 'https://chapel-59b48.web.app';

// Common painting aspect ratios (width / height) for natural variation.
const RATIOS = [0.72, 0.78, 0.82, 1.0, 1.18, 1.28, 1.4];
// Frame width tiers (in px). Heights are derived from ratio.
const SIZE_TIERS = [
  { width: 180, weight: 3 }, // small (more common)
  { width: 240, weight: 4 }, // medium
  { width: 320, weight: 2 }, // large
  { width: 400, weight: 1 }, // extra large (rare)
];

function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

function pickFrame(artwork) {
  const seed = artwork.id || artwork.title || '';
  const h = hashStr(seed);
  const ratio = RATIOS[h % RATIOS.length];
  // Weighted size pick
  const totalWeight = SIZE_TIERS.reduce((a, t) => a + t.weight, 0);
  let r = (h >> 3) % totalWeight;
  let size = SIZE_TIERS[0];
  for (const t of SIZE_TIERS) {
    if (r < t.weight) { size = t; break; }
    r -= t.weight;
  }
  // 4 frame styles for variety
  const style = (h >> 7) % 4;
  // Tiny rotation, mostly straight: -1.2°..+1.2°
  const rot = (((h >> 11) % 25) - 12) * 0.1;
  return { ratio, width: size.width, style, rot };
}

// Lazy image — only loads when in viewport. Reserves aspect-ratio space
// so the layout doesn't jump.
function LazyImage({ src, alt, ratio }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!ref.current || visible) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisible(true);
        obs.disconnect();
      }
    }, { rootMargin: '400px' });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: ratio,
        background: 'linear-gradient(135deg, #2a2218 0%, #1a1410 100%)',
        overflow: 'hidden',
      }}
    >
      {visible && src && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: loaded ? 1 : 0,
            transition: 'opacity 400ms ease',
          }}
        />
      )}
    </div>
  );
}

// Ornate gilt frame — pure CSS, four styles for variety.
function Frame({ artwork, onClick }) {
  const f = useMemo(() => pickFrame(artwork), [artwork.id]);
  const [hover, setHover] = useState(false);
  const height = f.width / f.ratio;

  // Gilt palette — three styles of gold + one antique silver
  const gilt = [
    'linear-gradient(135deg, #6b4f1a 0%, #c9a86c 22%, #f5e0a8 50%, #c9a86c 78%, #6b4f1a 100%)',
    'linear-gradient(135deg, #5a3a14 0%, #b8945a 25%, #e8cc8a 50%, #b8945a 75%, #4a2e10 100%)',
    'linear-gradient(135deg, #8a6a2a 0%, #d4b078 25%, #fff5d8 50%, #d4b078 75%, #6a4e1a 100%)',
    'linear-gradient(135deg, #5a5550 0%, #a8a098 25%, #e0d8c8 50%, #a8a098 75%, #4a4540 100%)', // antique silver
  ];
  const giltBg = gilt[f.style];

  // Frame thickness scales mildly with painting size
  const outerPad = f.width >= 320 ? 22 : f.width >= 240 ? 18 : 14;
  const matPad = f.width >= 320 ? 10 : f.width >= 240 ? 8 : 6;
  // Plate (label below frame) only on medium/large
  const showPlate = f.width >= 240;
  const matColor = f.style === 3 ? '#e8e2d4' : '#f0e7d0'; // cream/ivory mat

  return (
    <button
      onClick={() => onClick(artwork)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={`${artwork.title || 'Untitled'}${artwork.artist ? ' — ' + artwork.artist : ''}`}
      style={{
        background: 'transparent',
        border: 'none',
        padding: 0,
        margin: '0 18px 36px',
        cursor: 'pointer',
        flex: '0 0 auto',
        transform: `rotate(${f.rot}deg) ${hover ? 'translateY(-3px) scale(1.015)' : ''}`,
        transition: 'transform 220ms ease',
        filter: hover
          ? 'drop-shadow(0 18px 24px rgba(0,0,0,0.55))'
          : 'drop-shadow(0 10px 16px rgba(0,0,0,0.45))',
        textAlign: 'center',
        fontFamily: 'EB Garamond, Georgia, serif',
        color: '#3a2a18',
      }}
    >
      {/* Outer gilt frame */}
      <div style={{
        width: f.width,
        background: giltBg,
        padding: outerPad,
        boxShadow: `
          inset 0 0 0 1px rgba(0,0,0,0.4),
          inset 0 0 0 2px rgba(255,235,180,0.25),
          inset 3px 3px 0 rgba(255,255,255,0.18),
          inset -3px -3px 0 rgba(0,0,0,0.35),
          0 2px 4px rgba(0,0,0,0.3)
        `,
        borderRadius: 2,
        position: 'relative',
      }}>
        {/* Inner bevel ridge — dark groove between outer gilt and mat */}
        <div style={{
          background: 'linear-gradient(135deg, #1a1208 0%, #3a2a14 50%, #1a1208 100%)',
          padding: 3,
          boxShadow: `
            inset 0 0 0 1px rgba(0,0,0,0.6),
            inset 1px 1px 1px rgba(0,0,0,0.5)
          `,
        }}>
          {/* Cream mat */}
          <div style={{
            background: matColor,
            padding: matPad,
            boxShadow: `
              inset 1px 1px 0 rgba(0,0,0,0.12),
              inset -1px -1px 0 rgba(255,255,255,0.4)
            `,
          }}>
            {/* Inner gold liner around the painting */}
            <div style={{
              background: giltBg,
              padding: 2,
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.4)',
            }}>
              <div style={{ width: '100%', height }}>
                <LazyImage
                  src={artwork.imageUrl || artwork.coverUrl}
                  alt={artwork.title || ''}
                  ratio={f.ratio}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Tiny gold corner flourishes */}
        {[ 'tl', 'tr', 'bl', 'br' ].map(corner => {
          const pos = {
            tl: { top: 4, left: 4 },
            tr: { top: 4, right: 4 },
            bl: { bottom: 4, left: 4 },
            br: { bottom: 4, right: 4 },
          }[corner];
          return (
            <div key={corner} style={{
              position: 'absolute', width: 8, height: 8, ...pos,
              background: 'radial-gradient(circle, rgba(255,235,180,0.7) 0%, rgba(255,235,180,0) 70%)',
              borderRadius: '50%',
              pointerEvents: 'none',
            }} />
          );
        })}
      </div>

      {/* Brass plate */}
      {showPlate && (
        <div style={{
          marginTop: 6,
          display: 'inline-block',
          background: 'linear-gradient(180deg, #c9a86c 0%, #8a6a2a 100%)',
          color: '#1a1208',
          padding: '3px 12px',
          fontFamily: '"DM Mono", monospace',
          fontSize: '0.62rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4), 0 1px 2px rgba(0,0,0,0.4)',
          borderRadius: 1,
          maxWidth: f.width - 20,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {artwork.artist ? `${artwork.artist}` : (artwork.title || 'Untitled')}
          {artwork.year ? ` · ${artwork.year}` : ''}
        </div>
      )}
    </button>
  );
}

export default function Gallery({ embed = false, theme = 'dark' }) {
  const [artworks, setArtworks] = useState(null);
  const [error, setError] = useState(null);
  const lightMode = theme === 'light';

  useEffect(() => {
    fetch(ART_URL)
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(({ nodes }) => {
        // keep only artworks with an image
        const withImg = (nodes || []).filter(n => n.imageUrl || n.coverUrl);
        // Stable shuffle by id-hash so the wall layout is interesting but
        // doesn't change between visits.
        withImg.sort((a, b) => hashStr(a.id) - hashStr(b.id));
        setArtworks(withImg);
      })
      .catch(err => setError(err.message || 'Failed to load gallery'));
  }, []);

  // Wall theme — deep burgundy damask for dark, warm cream for light
  const wallBg = lightMode
    ? `
      radial-gradient(circle at 20% 20%, rgba(180,150,90,0.08) 0%, transparent 40%),
      radial-gradient(circle at 80% 60%, rgba(160,120,70,0.06) 0%, transparent 50%),
      linear-gradient(180deg, #e8dcc4 0%, #d8c8a8 100%)
    `
    : `
      radial-gradient(circle at 20% 20%, rgba(120,40,40,0.18) 0%, transparent 50%),
      radial-gradient(circle at 80% 70%, rgba(80,30,30,0.15) 0%, transparent 50%),
      linear-gradient(180deg, #2a1818 0%, #1a0d0d 100%)
    `;
  const titleColor = lightMode ? '#3a2a18' : '#e8d4a8';
  const subColor = lightMode ? '#7a5a3a' : 'rgba(232,212,168,0.55)';
  const railColor = lightMode ? '#5a3a20' : '#3a2614';

  return (
    <div style={{
      background: wallBg,
      backgroundAttachment: 'fixed',
      minHeight: '100vh',
      padding: embed ? '1.5rem 0.75rem 3rem' : '1rem 0 3rem',
      boxSizing: 'border-box',
      color: titleColor,
      fontFamily: 'EB Garamond, Georgia, serif',
    }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 0.5rem' }}>
        {/* Header */}
        <div style={{ marginBottom: '1.25rem', textAlign: 'center' }}>
          <div style={{
            fontFamily: '"DM Mono", monospace',
            fontSize: '0.65rem',
            textTransform: 'uppercase',
            letterSpacing: '0.2em',
            color: subColor,
            marginBottom: 4,
          }}>
            chapel · the gallery
          </div>
          <h1 style={{
            fontSize: '2.1rem',
            fontStyle: 'italic',
            fontWeight: 400,
            margin: 0,
            color: titleColor,
          }}>
            The gallery wall
          </h1>
          {artworks && (
            <p style={{ color: subColor, fontSize: '0.85rem', marginTop: 4 }}>
              {artworks.length} {artworks.length === 1 ? 'work' : 'works'} · click any frame to open
            </p>
          )}
        </div>

        {/* Picture rail */}
        <div style={{
          height: 4,
          background: `linear-gradient(180deg, ${railColor} 0%, rgba(0,0,0,0.4) 100%)`,
          boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
          marginBottom: '1.5rem',
        }} />

        {error && (
          <div style={{ color: '#e05555', textAlign: 'center', padding: '2rem' }}>{error}</div>
        )}

        {!artworks && !error && (
          <div style={{ color: subColor, fontStyle: 'italic', textAlign: 'center', padding: '3rem' }}>
            hanging the paintings…
          </div>
        )}

        {artworks && artworks.length === 0 && (
          <div style={{ color: subColor, fontStyle: 'italic', textAlign: 'center', padding: '3rem' }}>
            No artworks yet. Add one in Chapel and it will appear here.
          </div>
        )}

        {/* The wall — flex-wrap salon hang */}
        {artworks && artworks.length > 0 && (
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 0,
          }}>
            {artworks.map(a => (
              <Frame
                key={a.id}
                artwork={a}
                onClick={(art) => {
                  const href = embed ? `${CHAPEL_ORIGIN}/node/${art.id}` : `/node/${art.id}`;
                  if (embed) window.open(href, '_top');
                  else window.location.assign(href);
                }}
              />
            ))}
          </div>
        )}

        {embed && (
          <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
            <a
              href={CHAPEL_ORIGIN}
              target="_top"
              rel="noopener"
              style={{
                fontFamily: '"DM Mono", monospace',
                fontSize: '0.7rem',
                color: subColor,
                textDecoration: 'none',
                letterSpacing: '0.1em',
              }}
            >
              chapel ↗
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
