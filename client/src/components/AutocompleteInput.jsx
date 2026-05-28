import React, { useState, useEffect, useRef } from 'react';
import { autocomplete } from '../api.js';

const DEBOUNCE_MS = 350;
const MIN_CHARS = 2;
const AUTOCOMPLETE_TYPES = ['movie', 'tv', 'book', 'song', 'poem'];

export default function AutocompleteInput({ type, value, onChange, onSelect, placeholder }) {
  const [query, setQuery] = useState(value || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const timerRef = useRef(null);
  const wrapRef = useRef(null);

  const supportsAutocomplete = AUTOCOMPLETE_TYPES.includes(type);

  useEffect(() => {
    if (!supportsAutocomplete || query.length < MIN_CHARS) {
      setResults([]);
      setOpen(false);
      setSearched(false);
      return;
    }
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      setSearched(false);
      try {
        const { results: r } = await autocomplete(type, query);
        setResults(r);
        setOpen(true);
        setSearched(true);
      } catch (_) {
        setSearched(true);
      }
      finally { setLoading(false); }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timerRef.current);
  }, [query, type, supportsAutocomplete]);

  useEffect(() => {
    const handler = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function handleChange(e) {
    const v = e.target.value;
    setQuery(v);
    if (onChange) onChange(v);
  }

  function handleSelect(item) {
    setQuery(item.label);
    setOpen(false);
    if (onSelect) onSelect(item);
  }

  return (
    <div className="autocomplete-wrap" ref={wrapRef}>
      <input
        className="form-input"
        value={query}
        onChange={handleChange}
        placeholder={placeholder || (supportsAutocomplete ? 'Start typing to search…' : 'Enter title')}
        autoComplete="off"
      />
      {open && results.length > 0 && (
        <div className="autocomplete-dropdown">
          {results.map((item) => (
            <div key={item.id} className="autocomplete-item" onMouseDown={() => handleSelect(item)}>
              {item.posterUrl || item.coverUrl
                ? <img className="autocomplete-item-cover" src={item.posterUrl || item.coverUrl} alt="" />
                : <div className="autocomplete-item-cover" style={{ background: 'var(--surface-2)' }} />
              }
              <div>
                <div className="autocomplete-item-label">{item.label}</div>
                <div className="autocomplete-item-sub">
                  {[item.artist, item.author, item.year ? item.year : null].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {loading && <div className="form-hint" style={{ color: 'var(--gold-dim)' }}>Searching…</div>}
      {searched && results.length === 0 && query.length >= MIN_CHARS && !loading && (
        <div className="form-hint">
          No exact match found for "{query}". <strong>Check the spelling</strong>, or just type the full title and submit — you can always edit the details later.
        </div>
      )}
    </div>
  );
}
