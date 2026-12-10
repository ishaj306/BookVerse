'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Cover from './Cover';

/**
 * Choose a book from the library by typing part of its title or author. Works
 * with the keyboard (arrows, Enter, Escape) and is announced as a combobox.
 *
 * @param {object} props
 * @param {string} [props.id]
 * @param {{ id: string, title: string, author?: string | null, cover_url?: string | null }[]} props.books
 * @param {string} props.value the chosen book's id, or ''
 * @param {(id: string) => void} props.onChange
 * @param {string} [props.placeholder]
 * @param {string} [props.noneLabel] when given, a first option that clears the choice ("No link")
 * @param {(text: string) => Promise<object[]>} [props.onSearch] for a library too big to hold in the page: finds books on the server
 *        as the reader types, and `onChange` is then given the book too (so it can be remembered)
 */
export default function BookPicker({ id, books, value, onChange, placeholder = 'Search your library', noneLabel, onSearch }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const selected = books.find((b) => b.id === value);

  // What the server found for the text typed so far, when the library is too big to hold here.
  const [found, setFound] = useState(null);
  useEffect(() => {
    const text = query.trim();
    if (!onSearch || text.length < 2) return undefined;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const result = await onSearch(text);
        if (!stale) setFound({ text, books: result });
      } catch {
        // The books already here still answer.
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, onSearch]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const local = q ? books.filter((b) => b.title.toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q)) : books;
    const pool = found && found.text.toLowerCase() === q ? found.books : local;
    const list = pool.slice(0, 8);
    return noneLabel ? [{ id: '', title: noneLabel }, ...list] : list;
  }, [books, query, noneLabel, found]);

  function choose(option) {
    onChange(option.id, option);
    setOpen(false);
    setQuery('');
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(options.length, 1));
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="picker">
      <input
        id={id}
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={selected ? selected.title : placeholder}
        value={open ? query : selected?.title || ''}
        onFocus={() => { setOpen(true); setQuery(''); setActive(0); }}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      {open && (
        <ul className="picker-list" role="listbox" id={listId}>
          {options.length === 0 && <li className="picker-empty">No book in your library matches.</li>}
          {options.map((option, i) => (
            // onMouseDown, not onClick: the input loses focus (and closes the list) before a click lands.
            <li
              key={option.id || 'none'}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={option.id === value}
              className={`picker-opt ${i === active ? 'picker-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); choose(option); }}
              onMouseEnter={() => setActive(i)}
            >
              {/* The title is read out below; the little cover is only a picture. */}
              <span aria-hidden="true" style={{ display: 'flex', width: 28, flex: 'none' }}>
                {option.id && <Cover book={option} width={28} height={42} showAuthor={false} />}
              </span>
              <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{option.title}</span>
                {option.author && <span className="muted" style={{ fontSize: 13 }}>{option.author}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
