import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  generateJigsaw,
  getSavedJigsaws,
  saveJigsaw,
  deleteSavedJigsaw,
} from '../api.js';
import useAuth from '../useAuth.js';

const TYPE_ICONS = { artwork: '🖼', book: '📖', poem: '✦', article: '◈', song: '♪', movie: '◻', tv: '▣', quote: '❝' };

// ─── Puzzle piece SVG ─────────────────────────────────────────────────────
// Each piece is a square with a tab (bump out) or blank (dent in) on each
// non-boundary edge. Pieces interlock when laid out in a grid: every interior
// edge has a tab on one side and a matching blank on the other.

function tabCurve(from, to, type) {
  // type: 0=flat, +1=tab outward, -1=blank inward (relative to piece interior)
  if (type === 0) return `L ${to[0]} ${to[1]}`;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux; // outward normal (right of travel direction)
  const tabSize = len * 0.18;
  const sign = type;
  // 1/3 along, 1/2, 2/3 along
  const a = [from[0] + ux * len * 0.32, from[1] + uy * len * 0.32];
  const b = [from[0] + ux * len * 0.5 + nx * sign * tabSize * 1.6,
             from[1] + uy * len * 0.5 + ny * sign * tabSize * 1.6];
  const c = [from[0] + ux * len * 0.68, from[1] + uy * len * 0.68];
  return `L ${a[0]} ${a[1]} Q ${b[0]} ${b[1]} ${c[0]} ${c[1]} L ${to[0]} ${to[1]}`;
}

function piecePath(cellW, cellH, edges, pad) {
  // edges = { top, right, bottom, left }
  // Origin is (pad, pad); the rectangle goes (pad,pad) → (pad+cellW, pad+cellH).
  // Tabs extend out of that rectangle, eating into the pad.
  const x0 = pad, y0 = pad;
  const x1 = pad + cellW, y1 = pad + cellH;
  const tl = [x0, y0], tr = [x1, y0], br = [x1, y1], bl = [x0, y1];
  return [
    `M ${tl[0]} ${tl[1]}`,
    tabCurve(tl, tr, edges.top),       // top edge L→R; outward = up = +1
    tabCurve(tr, br, edges.right),     // right edge T→B; outward = right = +1
    tabCurve(br, bl, edges.bottom),    // bottom edge R→L; outward = down = +1
    tabCurve(bl, tl, edges.left),      // left edge B→T; outward = left = +1
    'Z',
  ].join(' ');
}

function gridEdges(r, c, rows, cols) {
  // Convention: every interior tile has tab on right + tab on bottom,
  // blank on left + blank on top. Boundary edges are flat.
  return {
    top:    r === 0 ? 0 : -1,
    right:  c === cols - 1 ? 0 : 1,
    bottom: r === rows - 1 ? 0 : 1,
    left:   c === 0 ? 0 : -1,
  };
}

// ─── Layout config ────────────────────────────────────────────────────────
const COLS = 4;
const ROWS = 3;
const CELL = 170;
const PAD = 32; // SVG canvas pad to accommodate outward tabs

// ─── Piece component ──────────────────────────────────────────────────────

function Piece({ piece, row, col, state, onClick }) {
  const edges = gridEdges(row, col, ROWS, COLS);
  const path = piecePath(CELL, CELL, edges, PAD);
  const totalW = CELL + PAD * 2;
  const totalH = CELL + PAD * 2;
  const clipId = `clip-${row}-${col}`;
  const hasImg = !!(piece.imageUrl || piece.coverUrl);
  const imgUrl = piece.imageUrl || piece.coverUrl;

  const flipped = state === 'correct' || state === 'hint';
  // Strokes per state
  const backStroke = state === 'correct' ? 'rgba(64,156,80,0.95)'
                   : state === 'hint'    ? 'rgba(201,168,108,0.95)'
                   : 'rgba(201,168,108,0.65)';
  const ribbonColor = state === 'correct' ? '#3f9450'
                    : state === 'hint'    ? '#c9a86c'
                    : null;

  const left = col * CELL - PAD;
  const top = row * CELL - PAD;

  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: totalW,
        height: totalH,
        perspective: 1200,
        zIndex: flipped ? 5 : 1,
      }}
    >
      <div
        onClick={() => onClick(piece, state)}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transformStyle: 'preserve-3d',
          transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          transition: 'transform 0.55s cubic-bezier(0.4, 0.1, 0.2, 1)',
          cursor: 'pointer',
        }}
      >
        {/* FRONT — keyword on cardboard */}
        <FaceSvg
          path={path}
          totalW={totalW}
          totalH={totalH}
          clipId={clipId + '-f'}
          backgroundFill="#e9dfc6"
          stroke="rgba(80,60,30,0.25)"
        >
          <text
            x={totalW / 2}
            y={totalH / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{
              fontFamily: 'DM Mono, monospace',
              fontSize: piece.keyword.length > 10 ? 14 : 18,
              fontWeight: 600,
              fill: '#3a2e18',
              letterSpacing: '0.04em',
              userSelect: 'none',
            }}
          >
            {piece.keyword}
          </text>
        </FaceSvg>

        {/* BACK — work cover */}
        <div style={{
          position: 'absolute',
          inset: 0,
          transform: 'rotateY(180deg)',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        }}>
          <FaceSvg
            path={path}
            totalW={totalW}
            totalH={totalH}
            clipId={clipId + '-b'}
            backgroundFill={hasImg ? 'transparent' : '#1a1a1a'}
            stroke={backStroke}
            strokeWidth={state === 'correct' || state === 'hint' ? 2.5 : 1.2}
            imageHref={hasImg ? imgUrl : null}
            tintColor={ribbonColor}
          >
            {!hasImg && (
              <text
                x={totalW / 2}
                y={totalH / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                style={{
                  fontFamily: 'EB Garamond, Georgia, serif',
                  fontStyle: 'italic',
                  fontSize: 14,
                  fill: '#e2ddd5',
                }}
              >
                {(piece.title || '').slice(0, 30)}
              </text>
            )}
          </FaceSvg>
        </div>
      </div>
    </div>
  );
}

function FaceSvg({ path, totalW, totalH, clipId, backgroundFill, stroke, strokeWidth = 1.2, imageHref, tintColor, children }) {
  return (
    <svg
      width={totalW}
      height={totalH}
      viewBox={`0 0 ${totalW} ${totalH}`}
      style={{
        position: 'absolute',
        inset: 0,
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.15))',
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={path} />
        </clipPath>
      </defs>
      <path d={path} fill={backgroundFill} stroke={stroke} strokeWidth={strokeWidth} />
      {imageHref && (
        <image
          href={imageHref}
          x="0"
          y="0"
          width={totalW}
          height={totalH}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${clipId})`}
        />
      )}
      {/* Tint overlay for state (correct=green, hint=amber) */}
      {tintColor && (
        <path d={path} fill={tintColor} opacity={0.18} />
      )}
      {/* subtle inner highlight along the path edge */}
      <path d={path} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" />
      {children}
    </svg>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────

const MAX_HINTS = 2;
const MAX_WRONGS = 3;

function pieceMatchesGuess(piece, guess) {
  if (!guess) return false;
  const q = guess.trim().toLowerCase();
  if (q.length < 2) return false;
  const title = (piece.title || '').toLowerCase();
  const author = (piece.author || '').toLowerCase();
  return title === q || author === q || title.includes(q) || author.includes(q);
}

export default function Jigsaw() {
  const { canWrite } = useAuth();
  const [prompt, setPrompt] = useState('');
  const [spec, setSpec] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [saved, setSaved] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [saving, setSaving] = useState(false);

  // ─── Game state ──────────────────────────────────────────────────────
  const [correct, setCorrect] = useState(() => new Set());
  const [hints, setHints] = useState(() => new Set());
  const [wrongs, setWrongs] = useState(0);
  const [guess, setGuess] = useState('');
  const [feedback, setFeedback] = useState(null); // { type: 'good'|'bad'|'dup'|'no-hints', text }

  useEffect(() => {
    getSavedJigsaws().then(({ items }) => setSaved(items || [])).catch(() => {});
  }, []);

  // Auto-clear feedback toast
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 1800);
    return () => clearTimeout(t);
  }, [feedback]);

  function resetGame() {
    setCorrect(new Set());
    setHints(new Set());
    setWrongs(0);
    setGuess('');
    setFeedback(null);
  }

  async function handleGenerate(e) {
    e?.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setSpec(null);
    resetGame();
    setSelected(null);
    try {
      const { spec: s } = await generateJigsaw(prompt.trim(), ROWS * COLS);
      setSpec(s);
    } catch (err) {
      setError(err.message || 'Failed to generate jigsaw');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!spec || saving) return;
    setSaving(true);
    try {
      const defaultName = spec.title || prompt.trim() || 'Untitled puzzle';
      const name = window.prompt('Save this puzzle as:', defaultName);
      if (name == null) { setSaving(false); return; } // cancelled
      const trimmed = name.trim() || defaultName;
      await saveJigsaw(prompt.trim(), spec, trimmed);
      const { items } = await getSavedJigsaws();
      setSaved(items || []);
      setFeedback({ type: 'good', text: `✓ Saved as "${trimmed}"` });
    } catch (err) {
      setFeedback({ type: 'bad', text: err.message || 'Save failed' });
    }
    setSaving(false);
  }

  function loadSaved(entry) {
    setPrompt(entry.prompt && entry.prompt.startsWith('(untitled-') ? '' : (entry.prompt || ''));
    setSpec(entry.spec);
    resetGame();
    setSelected(null);
    setShowLibrary(false);
  }

  async function handleDeleteSaved(id) {
    try {
      await deleteSavedJigsaw(id);
      setSaved(prev => prev.filter(s => s.id !== id));
    } catch (_) {}
  }

  // ─── Game actions ─────────────────────────────────────────────────────

  const totalPieces = spec ? spec.pieces.length : 0;
  const revealed = correct.size + hints.size;
  const gameOver = wrongs >= MAX_WRONGS || (totalPieces > 0 && revealed >= totalPieces);
  const won = totalPieces > 0 && correct.size + hints.size >= totalPieces && wrongs < MAX_WRONGS;

  function pieceState(idx) {
    if (correct.has(idx)) return 'correct';
    if (hints.has(idx)) return 'hint';
    return 'closed';
  }

  function handleGuessSubmit(e) {
    e?.preventDefault();
    if (!spec || gameOver) return;
    const g = guess.trim();
    if (!g) return;

    // Find the first unrevealed piece matching the guess
    const matchIdx = spec.pieces.findIndex((p, i) => {
      if (correct.has(i) || hints.has(i)) return false;
      return pieceMatchesGuess(p, g);
    });

    if (matchIdx >= 0) {
      setCorrect(prev => new Set([...prev, matchIdx]));
      setFeedback({ type: 'good', text: `✓ ${spec.pieces[matchIdx].title}` });
      setGuess('');
    } else {
      // Already-revealed match? Don't penalise.
      const dupIdx = spec.pieces.findIndex(p => pieceMatchesGuess(p, g));
      if (dupIdx >= 0) {
        setFeedback({ type: 'dup', text: 'Already revealed.' });
      } else {
        setWrongs(w => w + 1);
        setFeedback({ type: 'bad', text: `✗ Not in this jigsaw.` });
      }
      setGuess('');
    }
  }

  function handlePieceClick(piece, state) {
    // Already revealed — open preview
    if (state === 'correct' || state === 'hint') {
      setSelected(piece);
      return;
    }
    // Closed piece: spend a hint if available
    if (gameOver) return;
    if (hints.size >= MAX_HINTS) {
      setFeedback({ type: 'no-hints', text: `No hints left (${MAX_HINTS} max).` });
      return;
    }
    const idx = spec.pieces.indexOf(piece);
    if (idx < 0) return;
    setHints(prev => new Set([...prev, idx]));
    setFeedback({ type: 'hint', text: `Hint used (${hints.size + 1}/${MAX_HINTS}).` });
  }

  const totalGridW = COLS * CELL + PAD * 2;
  const totalGridH = ROWS * CELL + PAD * 2;

  return (
    <div style={{
      background: '#f0e8d4',
      minHeight: 'calc(100vh - 60px)',
      // subtle paper texture
      backgroundImage:
        'radial-gradient(circle at 25% 25%, rgba(120,90,40,0.04) 0%, transparent 40%),' +
        'radial-gradient(circle at 75% 75%, rgba(120,90,40,0.05) 0%, transparent 50%)',
    }}>
      <form className="viz-prompt-bar" onSubmit={handleGenerate} style={{ borderBottomColor: 'rgba(80,60,30,0.15)' }}>
        <div style={{ flex: 1 }}>
          <input
            className="viz-prompt-input"
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder={canWrite ? 'A theme — or leave blank for a varied jigsaw' : 'Sign in to compose new jigsaws'}
            disabled={loading || !canWrite}
            style={{ background: 'transparent', color: '#3a2e18' }}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading || !canWrite}>
          {loading ? 'Cutting…' : 'New jigsaw'}
        </button>
        {spec && (
          <button type="button" className="btn btn-ghost" onClick={resetGame} style={{ fontSize: '0.8rem' }} title="Flip all pieces back, reset score">
            ↻ Reset
          </button>
        )}
        {spec && canWrite && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
            style={{ fontSize: '0.85rem' }}
            title="Save this puzzle so you can play it again later"
          >
            {saving ? 'Saving…' : '☆ Save puzzle'}
          </button>
        )}
      </form>

      <div style={{ padding: '2rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
        {/* Header */}
        {spec && (
          <div style={{ marginBottom: '1.5rem', textAlign: 'center', maxWidth: 700 }}>
            <div style={{
              fontFamily: 'DM Mono, monospace',
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              letterSpacing: '0.15em',
              color: 'rgba(80,60,30,0.6)',
            }}>
              Jigsaw {prompt ? `· ${prompt}` : ''}
            </div>
            <div style={{
              fontFamily: 'EB Garamond, Georgia, serif',
              fontStyle: 'italic',
              fontSize: '1.5rem',
              marginTop: 4,
              color: '#5a3e18',
            }}>
              {spec.title}
            </div>
            {spec.subtitle && (
              <div style={{ fontSize: '0.85rem', color: 'rgba(80,60,30,0.65)', marginTop: 4 }}>
                {spec.subtitle}
              </div>
            )}
          </div>
        )}

        {loading && (
          <div style={{ color: 'rgba(80,60,30,0.6)', fontFamily: 'EB Garamond, Georgia, serif', fontStyle: 'italic', padding: '4rem 0' }}>
            cutting the pieces…
          </div>
        )}

        {!loading && !spec && !error && (
          <div style={{ textAlign: 'center', padding: '4rem 1rem', maxWidth: 480 }}>
            <div style={{ fontFamily: 'EB Garamond, Georgia, serif', fontStyle: 'italic', fontSize: '1.3rem', color: 'rgba(80,60,30,0.7)', marginBottom: '0.5rem' }}>
              A puzzle of your library.
            </div>
            <div style={{ fontSize: '0.85rem', color: 'rgba(80,60,30,0.6)', lineHeight: 1.6 }}>
              Each keyword hides a work. Type the title or author to guess. {MAX_HINTS} hints, {MAX_WRONGS} wrong guesses, then it's over. Add a theme — or leave blank for a surprise.
            </div>
          </div>
        )}

        {error && !loading && (
          <div style={{ padding: '2rem', textAlign: 'center' }}>
            <div style={{ color: '#a04040', marginBottom: '0.5rem' }}>{error}</div>
            <button className="btn btn-ghost" onClick={() => setError(null)}>Try again</button>
          </div>
        )}

        {/* Grid */}
        {spec && (
          <div style={{
            position: 'relative',
            width: totalGridW,
            height: totalGridH,
            maxWidth: '100%',
            transformOrigin: 'top center',
            marginBottom: '6rem', // room for fixed bottom bar
          }}>
            {spec.pieces.slice(0, ROWS * COLS).map((piece, idx) => {
              const r = Math.floor(idx / COLS);
              const c = idx % COLS;
              return (
                <Piece
                  key={piece.id + '-' + idx}
                  piece={piece}
                  row={r}
                  col={c}
                  state={pieceState(idx)}
                  onClick={handlePieceClick}
                />
              );
            })}
          </div>
        )}

        {/* Game state — won/lost overlay */}
        {spec && gameOver && (
          <div style={{
            margin: '1rem 0',
            padding: '1rem 1.5rem',
            border: '1px solid rgba(80,60,30,0.3)',
            borderRadius: 4,
            background: 'rgba(255,255,255,0.5)',
            textAlign: 'center',
            maxWidth: 540,
          }}>
            <div style={{
              fontFamily: 'EB Garamond, Georgia, serif',
              fontStyle: 'italic',
              fontSize: '1.4rem',
              color: won ? '#3f9450' : '#a04040',
              marginBottom: 4,
            }}>
              {won ? 'You found them all.' : 'Three wrong. The puzzle wins.'}
            </div>
            <div style={{ fontSize: '0.85rem', color: 'rgba(80,60,30,0.7)' }}>
              {correct.size} guessed · {hints.size} hint{hints.size !== 1 ? 's' : ''} · {wrongs} wrong
            </div>
            <button className="btn btn-ghost" onClick={resetGame} style={{ marginTop: 8, fontSize: '0.8rem' }}>
              ↻ Play again
            </button>
          </div>
        )}

        {/* Selected work panel */}
        {selected && (
          <div className="map-preview-panel" style={{ position: 'fixed', bottom: 24, left: 24, right: 24, maxWidth: 480, margin: '0 auto' }}>
            <button className="map-preview-close" onClick={() => setSelected(null)}>×</button>
            <div className="map-preview-content">
              {(selected.imageUrl || selected.coverUrl) && (
                <img src={selected.imageUrl || selected.coverUrl} alt="" className="map-preview-cover" />
              )}
              <div className="map-preview-info">
                <div className="map-preview-type">{TYPE_ICONS[selected.type_]} {selected.type_}</div>
                <div className="map-preview-title">{selected.title}</div>
                {selected.author && <div className="map-preview-sub">{selected.author}</div>}
                {selected.year && <div className="map-preview-sub">{selected.year}</div>}
                {selected.tags?.length > 0 && (
                  <div className="map-preview-tags">
                    {selected.tags.slice(0, 5).map(t => <span key={t} className="tag">{t}</span>)}
                  </div>
                )}
                <Link to={`/node/${selected.id}`} className="map-preview-link">Open →</Link>
              </div>
            </div>
          </div>
        )}

        {/* Saved library — always visible so you know save exists */}
        <button className="viz-library-toggle" onClick={() => setShowLibrary(!showLibrary)}>
          {showLibrary ? '×' : `${saved.length} saved`}
        </button>
        {showLibrary && (
          <div className="viz-library-panel">
            <div className="viz-library-title">Saved jigsaws</div>
            {saved.length === 0 ? (
              <div style={{
                padding: '0.75rem 0.5rem',
                color: 'var(--text-muted)',
                fontStyle: 'italic',
                fontSize: '0.85rem',
                lineHeight: 1.5,
              }}>
                Nothing saved yet. Generate a puzzle and click <strong style={{ color: 'var(--gold)' }}>☆ Save puzzle</strong> to keep it.
              </div>
            ) : saved.map((entry) => {
              const display = entry.name || entry.spec?.title || entry.prompt || 'Untitled';
              return (
                <div key={entry.id} className="viz-library-item">
                  <button className="viz-library-item-btn" onClick={() => loadSaved(entry)}>
                    <div className="viz-library-item-prompt">{display}</div>
                    <div className="viz-library-item-date">
                      {(entry.spec?.pieces || []).length} pieces
                      {entry.prompt && entry.prompt !== display ? ` · "${entry.prompt}"` : ''}
                    </div>
                  </button>
                  {canWrite && (
                    <button className="viz-library-item-del" onClick={() => handleDeleteSaved(entry.id)}>×</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom guess bar */}
      {spec && (
        <div style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'rgba(240,232,212,0.95)',
          borderTop: '1px solid rgba(80,60,30,0.2)',
          padding: '0.75rem 1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
          justifyContent: 'center',
          zIndex: 30,
          backdropFilter: 'blur(6px)',
        }}>
          <form onSubmit={handleGuessSubmit} style={{ display: 'flex', gap: '0.5rem', flex: '1 1 320px', maxWidth: 480 }}>
            <input
              type="text"
              value={guess}
              onChange={e => setGuess(e.target.value)}
              placeholder={gameOver ? 'Game over — reset to play again' : 'Guess: type a title or author…'}
              disabled={gameOver}
              autoFocus
              style={{
                flex: 1,
                background: 'rgba(255,255,255,0.6)',
                border: '1px solid rgba(80,60,30,0.3)',
                color: '#3a2e18',
                fontFamily: 'EB Garamond, Georgia, serif',
                fontSize: '1rem',
                padding: '0.5rem 0.75rem',
                borderRadius: 3,
                outline: 'none',
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={gameOver || !guess.trim()}
              style={{ fontSize: '0.85rem' }}
            >
              Guess
            </button>
          </form>

          {/* Score line */}
          <div style={{
            display: 'flex',
            gap: '1rem',
            fontFamily: 'DM Mono, monospace',
            fontSize: '0.75rem',
            color: '#3a2e18',
            letterSpacing: '0.04em',
          }}>
            <span style={{ color: '#3f9450' }}>✓ {correct.size}/{totalPieces}</span>
            <span style={{ color: hints.size >= MAX_HINTS ? '#a04040' : '#8a6b2a' }}>◇ Hints {hints.size}/{MAX_HINTS}</span>
            <span style={{ color: wrongs > 0 ? '#a04040' : 'rgba(80,60,30,0.6)' }}>✗ Wrong {wrongs}/{MAX_WRONGS}</span>
          </div>

          {/* Feedback toast */}
          {feedback && (
            <div style={{
              fontFamily: 'EB Garamond, Georgia, serif',
              fontStyle: 'italic',
              fontSize: '0.9rem',
              color: feedback.type === 'good' ? '#3f9450'
                  : feedback.type === 'bad' ? '#a04040'
                  : '#8a6b2a',
            }}>
              {feedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
