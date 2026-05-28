import React, { useEffect, useState, useMemo, useRef, useLayoutEffect } from 'react';

// Bookshelf renderer — vertical spines, click to pull off and open detail page.
// Used by /shelf (in-app) and /embed/shelf (iframe).

const BOOKS_URL = '/api/nodes?type=book&slim=1&limit=1000';
const CHAPEL_ORIGIN = 'https://chapel-59b48.web.app';

// Curated book-binding palette — old library bindings: oxblood, navy, forest,
// tan, cream, charcoal, olive, burgundy, ochre. Keep saturation low.
const SPINE_PALETTE = [
  { bg: '#5a2a2a', fg: '#e8d8a8' }, // oxblood
  { bg: '#2a3a52', fg: '#d8c896' }, // navy
  { bg: '#2f4a32', fg: '#dac596' }, // forest
  { bg: '#7a5a3a', fg: '#f0e3c4' }, // tan
  { bg: '#c9b890', fg: '#3a2a18' }, // cream
  { bg: '#3a3530', fg: '#c9a86c' }, // charcoal
  { bg: '#5a5a2a', fg: '#e8e0b8' }, // olive
  { bg: '#6a2a2a', fg: '#f0d8a8' }, // burgundy
  { bg: '#a8753a', fg: '#f5e8c8' }, // ochre
  { bg: '#3a4a4a', fg: '#d8c896' }, // teal-grey
  { bg: '#4a2a3a', fg: '#e8c8b8' }, // plum
  { bg: '#8a6a2a', fg: '#fff5d8' }, // gold-brown
];

function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

function spineFor(book) {
  const seed = book.id || book.title || '';
  const h = hashStr(seed);
  const palette = SPINE_PALETTE[h % SPINE_PALETTE.length];
  // Width 30..52, height 175..235 — vary so shelf looks natural.
  const width = 30 + ((h >> 3) % 23);
  const height = 175 + ((h >> 7) % 60);
  // 2 = thin gold band style, 1 = double band, 0 = plain
  const decoration = (h >> 11) % 3;
  return { ...palette, width, height, decoration };
}

function Spine({ book, onClick, lifted, grow = false }) {
  const s = useMemo(() => spineFor(book), [book.id]);
  const [hover, setHover] = useState(false);
  const title = book.title || 'Untitled';
  const author = book.author || '';

  // Truncate so it fits along the spine
  const maxChars = Math.floor(s.height / 9);
  const titleDisplay = title.length > maxChars ? title.slice(0, maxChars - 1) + '…' : title;
  const authorDisplay = author.length > 22 ? author.slice(0, 21) + '…' : author;

  const transform = lifted
    ? `translateY(-32px) rotateY(-22deg) rotateZ(-3deg)`
    : hover
      ? `translateY(-8px)`
      : 'translateY(0)';

  return (
    <button
      onClick={() => onClick(book)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={`${title}${author ? ' — ' + author : ''}`}
      style={{
        position: 'relative',
        flex: grow ? `1 1 ${s.width}px` : '0 0 auto',
        width: s.width,
        minWidth: Math.max(20, Math.floor(s.width * 0.7)),
        maxWidth: Math.ceil(s.width * 1.6),
        height: s.height,
        marginRight: 1,
        background: `linear-gradient(90deg,
          rgba(0,0,0,0.35) 0%,
          rgba(0,0,0,0.1) 6%,
          ${s.bg} 14%,
          ${s.bg} 86%,
          rgba(0,0,0,0.15) 94%,
          rgba(0,0,0,0.4) 100%)`,
        color: s.fg,
        border: 'none',
        borderRadius: '2px 2px 1px 1px',
        cursor: 'pointer',
        transform,
        transformOrigin: 'bottom center',
        transition: lifted
          ? 'transform 360ms cubic-bezier(0.4, 0, 0.2, 1)'
          : 'transform 220ms ease',
        boxShadow: hover || lifted
          ? '0 6px 18px rgba(0,0,0,0.55), inset 1px 0 1px rgba(255,255,255,0.06)'
          : '0 2px 4px rgba(0,0,0,0.4), inset 1px 0 1px rgba(255,255,255,0.04)',
        padding: 0,
        overflow: 'hidden',
      }}
    >
      {/* Decorative gold bands near top and bottom */}
      {s.decoration !== 0 && (
        <>
          <div style={{
            position: 'absolute', left: 0, right: 0, top: 18, height: 1,
            background: s.fg, opacity: 0.55,
          }} />
          <div style={{
            position: 'absolute', left: 0, right: 0, bottom: 18, height: 1,
            background: s.fg, opacity: 0.55,
          }} />
          {s.decoration === 1 && (
            <>
              <div style={{
                position: 'absolute', left: 0, right: 0, top: 22, height: 1,
                background: s.fg, opacity: 0.35,
              }} />
              <div style={{
                position: 'absolute', left: 0, right: 0, bottom: 22, height: 1,
                background: s.fg, opacity: 0.35,
              }} />
            </>
          )}
        </>
      )}

      {/* Title — written vertically along the spine */}
      <div style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
        whiteSpace: 'nowrap',
        fontFamily: 'EB Garamond, Georgia, serif',
        fontStyle: 'italic',
        fontSize: Math.max(10, Math.min(13, s.width * 0.34)),
        letterSpacing: '0.02em',
        textShadow: '0 1px 0 rgba(0,0,0,0.4)',
        pointerEvents: 'none',
        maxWidth: s.height - 50,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}>
        {titleDisplay}
      </div>

      {/* Author near bottom, also vertical */}
      {authorDisplay && (
        <div style={{
          position: 'absolute',
          bottom: 30,
          left: '50%',
          transform: 'translateX(-50%) rotate(90deg)',
          transformOrigin: 'center center',
          whiteSpace: 'nowrap',
          fontFamily: '"DM Mono", monospace',
          fontSize: Math.max(7, Math.min(9, s.width * 0.22)),
          letterSpacing: '0.04em',
          opacity: 0.75,
          pointerEvents: 'none',
          maxWidth: s.height - 60,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {authorDisplay}
        </div>
      )}
    </button>
  );
}

// Greedy-pack books into shelves so each row fits the available width.
// Returns array of { books: [...], totalWidth: number }.
function packShelves(books, availableWidth) {
  if (!books?.length || !availableWidth) return [];
  const withSpines = books.map(b => ({ book: b, spine: spineFor(b) }));
  const totalWidth = withSpines.reduce((acc, x) => acc + x.spine.width + 1, 0);
  const idealShelfCount = Math.max(1, Math.round(totalWidth / availableWidth));
  const target = totalWidth / idealShelfCount;

  const shelves = [];
  let current = [];
  let currentWidth = 0;
  for (const item of withSpines) {
    const w = item.spine.width + 1;
    // Start a new shelf if this one is full enough that adding another book
    // would push it well past the target.
    if (current.length && currentWidth + w / 2 > target) {
      shelves.push({ books: current.map(c => c.book), totalWidth: currentWidth });
      current = [];
      currentWidth = 0;
    }
    current.push(item);
    currentWidth += w;
  }
  if (current.length) shelves.push({ books: current.map(c => c.book), totalWidth: currentWidth });
  return shelves;
}

export default function Shelf({ embed = false, theme = 'dark' }) {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState(null);
  const [opening, setOpening] = useState(null); // book id being pulled off
  const shelvesContainerRef = useRef(null);
  const [shelfWidth, setShelfWidth] = useState(0);

  const lightMode = theme === 'light';

  // Measure available shelf width and re-pack on resize
  useLayoutEffect(() => {
    function measure() {
      if (shelvesContainerRef.current) {
        // Subtract horizontal padding (1.25rem * 2 = 40px)
        setShelfWidth(shelvesContainerRef.current.offsetWidth - 40);
      }
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    fetch(BOOKS_URL)
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(({ nodes }) => {
        // sort by author then title for shelf-feel
        const sorted = [...(nodes || [])].sort((a, b) => {
          const aa = (a.author || 'zzz').toLowerCase();
          const bb = (b.author || 'zzz').toLowerCase();
          if (aa !== bb) return aa.localeCompare(bb);
          return (a.title || '').localeCompare(b.title || '');
        });
        setBooks(sorted);
      })
      .catch(err => setError(err.message || 'Failed to load shelf'));
  }, []);

  function openBook(book) {
    setOpening(book.id);
    const target = embed ? '_top' : '_self';
    const href = embed ? `${CHAPEL_ORIGIN}/node/${book.id}` : `/node/${book.id}`;
    setTimeout(() => {
      if (embed) {
        window.open(href, target);
      } else {
        window.location.assign(href);
      }
    }, 380);
  }

  // Theme tokens
  const pageBg = lightMode ? '#efe9dc' : '#15110b';
  const wallBg = lightMode
    ? 'linear-gradient(180deg, #efe9dc 0%, #e3dac5 100%)'
    : 'linear-gradient(180deg, #1a1410 0%, #0f0c08 100%)';
  const woodTop = lightMode ? '#7a5530' : '#3d2818';
  const woodMid = lightMode ? '#5a3d20' : '#2a1a0e';
  const woodBot = lightMode ? '#3a2614' : '#1a0f08';
  const titleColor = lightMode ? '#3a2a18' : '#e8dcc4';
  const subColor = lightMode ? '#7a6a4a' : 'rgba(232,220,196,0.55)';

  const shelves = useMemo(
    () => (books && shelfWidth ? packShelves(books, shelfWidth) : []),
    [books, shelfWidth]
  );

  return (
    <div style={{
      background: pageBg,
      minHeight: embed ? '100vh' : 'auto',
      padding: embed ? '1.5rem 1rem' : '0',
      boxSizing: 'border-box',
      color: titleColor,
      fontFamily: 'EB Garamond, Georgia, serif',
    }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '1.5rem', textAlign: embed ? 'center' : 'left' }}>
          <div style={{
            fontFamily: '"DM Mono", monospace',
            fontSize: '0.65rem',
            textTransform: 'uppercase',
            letterSpacing: '0.18em',
            color: subColor,
            marginBottom: 4,
          }}>
            chapel · the shelf
          </div>
          <h1 style={{
            fontSize: '2rem',
            fontStyle: 'italic',
            fontWeight: 400,
            margin: 0,
            color: titleColor,
          }}>
            Books I've read
          </h1>
          {books && (
            <p style={{ color: subColor, fontSize: '0.85rem', marginTop: 4 }}>
              {books.length} {books.length === 1 ? 'volume' : 'volumes'} on the shelf · click a spine to open
            </p>
          )}
        </div>

        {error && (
          <div style={{ color: '#e05555', textAlign: 'center', padding: '2rem' }}>{error}</div>
        )}

        {!books && !error && (
          <div style={{ color: subColor, fontStyle: 'italic', textAlign: 'center', padding: '3rem' }}>
            pulling books down…
          </div>
        )}

        {books && books.length === 0 && (
          <div style={{ color: subColor, fontStyle: 'italic', textAlign: 'center', padding: '3rem' }}>
            The shelf is empty. Add a book in Chapel and it will appear here.
          </div>
        )}

        {/* Shelves */}
        <div
          ref={shelvesContainerRef}
          style={{
            background: wallBg,
            borderRadius: 4,
            padding: '1.5rem 1.25rem 0.5rem',
            boxShadow: lightMode
              ? 'inset 0 2px 12px rgba(0,0,0,0.08)'
              : 'inset 0 2px 18px rgba(0,0,0,0.6)',
            perspective: '1200px',
          }}
        >
          {shelves.map((shelf, idx) => (
            <div key={idx} style={{ marginBottom: '0.5rem' }}>
              {/* Books row stretches to fill the full shelf width via flex-grow */}
              <div style={{
                display: 'flex',
                alignItems: 'flex-end',
                flexWrap: 'nowrap',
                paddingTop: 40, // room for hover lift
                gap: 0,
              }}>
                {shelf.books.map(b => (
                  <Spine
                    key={b.id}
                    book={b}
                    onClick={openBook}
                    lifted={opening === b.id}
                    grow={true}
                  />
                ))}
              </div>
              {/* The wooden shelf plank below */}
              <div style={{
                height: 14,
                background: `linear-gradient(180deg, ${woodTop} 0%, ${woodMid} 50%, ${woodBot} 100%)`,
                borderRadius: '0 0 2px 2px',
                boxShadow: '0 4px 8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)',
                marginBottom: '1rem',
              }} />
            </div>
          ))}
        </div>

        {embed && (
          <div style={{ textAlign: 'center', marginTop: '1rem' }}>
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
