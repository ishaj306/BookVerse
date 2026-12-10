'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import BookPicker from '@/components/BookPicker';
import Cover from '@/components/Cover';
import NextForSky from '@/components/NextForSky';
import SkyCanvas from '@/components/SkyCanvas';
import { PearlRating } from '@/components/ornaments';
import { ErrorNote } from '@/components/States';
import { STATUS_LABELS, api, invalidate, titleCase, useApi } from '@/lib/client-api';
import { allThreads, deriveEdges, searchSky, themeLabels } from '@/lib/sky';
import { useSkyLayout } from '@/lib/use-sky-layout';

const THREAD_NAMES = { manual: 'your link', shared_tag: 'shared tag', shared_genre: 'genre' };

/**
 * Find a book or a theme in the sky by typing: the reader does not have to hunt for it
 * among a thousand stars. It is a combobox, so it works with the keyboard and a screen reader.
 */
function SkySearch({ nodes, onBook, onTag, inputRef }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

  const options = useMemo(() => {
    const found = searchSky(nodes, text);
    return [
      ...found.books.map((b) => ({ kind: 'book', key: b.id, label: b.title, hint: b.author || '' })),
      ...found.tags.map((t) => ({ kind: 'tag', key: `tag:${t.tag}`, tag: t.tag, label: `Light up “${t.tag}”`, hint: `${t.count} ${t.count === 1 ? 'book' : 'books'}` })),
    ];
  }, [nodes, text]);

  function choose(option) {
    if (!option) return;
    if (option.kind === 'book') onBook(option.key);
    else onTag(option.tag);
    setText('');
    setOpen(false);
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(options.length, 1));
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      if (open || text) {
        setOpen(false);
        setText('');
      } else {
        event.currentTarget.blur();
      }
    }
  }

  return (
    <div className="sky-search">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        aria-label="Find a book or a theme in your sky"
        placeholder="Find a book or theme"
        autoComplete="off"
        value={text}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {open && text.trim() && (
        <ul className="sky-results" role="listbox" id={listId}>
          {options.length === 0 && <li className="sky-result-empty">Nothing in your sky matches.</li>}
          {options.map((option, i) => (
            // onMouseDown, not onClick: the input loses focus (and closes the list) before a click lands.
            <li
              key={option.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`sky-result ${i === active ? 'sky-result-on' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); choose(option); }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="sky-result-label">{option.label}</span>
              {option.hint && <span className="sky-result-hint">{option.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Constellation() {
  const graph = useApi('/api/constellation');
  const [year, setYear] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [tagFilter, setTagFilter] = useState(null);
  const [moved, setMoved] = useState({});
  const [linkTo, setLinkTo] = useState('');
  const [message, setMessage] = useState(null);
  const [nextOpen, setNextOpen] = useState(false);
  const control = useRef(null);
  const searchInput = useRef(null);

  const allNodes = useMemo(() => graph.data?.nodes || [], [graph.data]);
  const ribbons = useMemo(() => graph.data?.manual || [], [graph.data]);
  const saved = graph.data?.layout ?? null;

  // The threads between books are worked out here from their tags, never stored.
  const everyThread = useMemo(() => allThreads(ribbons, deriveEdges(allNodes)), [ribbons, allNodes]);

  // Where the stars go: always for the whole library, so a year filter does not move anything.
  const layout = useSkyLayout(allNodes.length ? { nodes: allNodes, edges: everyThread, saved } : null);
  const positions = useMemo(() => (layout.positions ? { ...layout.positions, ...moved } : null), [layout.positions, moved]);

  // What is on show: all of it, or the books finished in one year.
  const nodes = useMemo(() => (year ? allNodes.filter((n) => n.finishedAt?.startsWith(year)) : allNodes), [allNodes, year]);
  const threads = useMemo(() => {
    if (!year) return everyThread;
    const shown = new Set(nodes.map((n) => n.id));
    return allThreads(ribbons.filter((r) => shown.has(r.source) && shown.has(r.target)), deriveEdges(nodes));
  }, [year, everyThread, ribbons, nodes]);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const neighbours = useMemo(() => {
    const m = new Map(nodes.map((n) => [n.id, new Set()]));
    for (const t of threads) {
      m.get(t.source)?.add(t.target);
      m.get(t.target)?.add(t.source);
    }
    return m;
  }, [nodes, threads]);

  const themes = useMemo(() => (positions ? themeLabels(nodes, positions) : []), [nodes, positions]);
  const litIds = useMemo(() => (tagFilter ? new Set(nodes.filter((n) => n.tags.includes(tagFilter)).map((n) => n.id)) : null), [nodes, tagFilter]);
  const years = useMemo(() => [...new Set(allNodes.filter((n) => n.finishedAt).map((n) => n.finishedAt.slice(0, 4)))].sort().reverse(), [allNodes]);

  const selected = byId.get(selectedId) ?? null;
  const connections = selected
    ? threads
        .filter((t) => t.source === selected.id || t.target === selected.id)
        .map((t) => ({ node: byId.get(t.source === selected.id ? t.target : t.source), type: t.type }))
        .filter((c) => c.node)
        .sort((a, b) => (a.type === 'manual' ? -1 : 0) - (b.type === 'manual' ? -1 : 0))
    : [];
  // Books a thread could be drawn to, in the shape the book picker wants.
  const linkable = useMemo(
    () => (selected ? nodes.filter((n) => n.id !== selected.id && !neighbours.get(selected.id)?.has(n.id)).map((n) => ({ id: n.id, title: n.title, author: n.author, cover_url: n.coverUrl })) : []),
    [nodes, selected, neighbours]
  );

  // Remember where the stars are: after a layout that placed new books, and after a star is dragged.
  const canSave = useRef(true);
  const lastSaved = useRef('');
  useEffect(() => {
    if (!positions || layout.status !== 'done' || !canSave.current) return undefined;
    const known = new Set(Object.keys(saved || {}));
    const needsSaving = allNodes.some((n) => !known.has(n.id)) || Object.keys(moved).length > 0;
    if (!needsSaving) return undefined;
    const body = Object.fromEntries(allNodes.filter((n) => positions[n.id]).map((n) => [n.id, positions[n.id]]));
    const signature = JSON.stringify(body);
    if (signature === lastSaved.current) return undefined;
    const timer = setTimeout(() => {
      lastSaved.current = signature;
      api('/api/constellation/layout', { method: 'PUT', body: { positions: body } }).then(() => {
        // What is saved is now what the server would send, so the page does not save it again.
        graph.mutate((current) => (current ? { ...current, layout: body } : current), { revalidate: false });
      }).catch((e) => {
        // The database has no room for it yet (migration 006), or the request failed: the sky still works, it is just laid out again next time.
        if (e.status === 503) canSave.current = false;
        lastSaved.current = '';
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [positions, layout.status, saved, allNodes, moved, graph]);

  // Development only (removed from production builds): what the layout is doing, for checking saved places.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      window.__skyLayout = { status: layout.status, placed: layout.placed.length, saved: Object.keys(saved || {}).length, books: allNodes.length };
    }
  });

  const selectNode = useCallback((id) => {
    setSelectedId(id);
    if (id) {
      setNextOpen(false);
      control.current?.flyTo(id);
    }
  }, []);

  // Light up a theme (or put the lights out), and bring its books into view.
  const chooseTag = useCallback((tag) => {
    const next = tag === tagFilter ? null : tag;
    setTagFilter(next);
    control.current?.fit(true, next ? new Set(nodes.filter((n) => n.tags.includes(next)).map((n) => n.id)) : null);
  }, [tagFilter, nodes]);

  function chooseYear(next) {
    setYear(next);
    setSelectedId(null);
    setTagFilter(null);
    // The new stars fit themselves into view (see SkyCanvas).
  }

  const describe = useCallback((id) => {
    const n = byId.get(id);
    if (!n) return '';
    const count = neighbours.get(id)?.size || 0;
    const tags = n.tags.length ? `Tags: ${n.tags.slice(0, 6).join(', ')}.` : 'No tags yet.';
    return `${n.title}${n.author ? ` by ${n.author}` : ''}. ${count === 0 ? 'No threads yet.' : `${count} ${count === 1 ? 'thread' : 'threads'}.`} ${tags} Press Enter for details.`;
  }, [byId, neighbours]);

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    function onKey(event) {
      const el = event.target;
      const typing = el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function drawThread() {
    setMessage(null);
    try {
      await api('/api/connections', { method: 'POST', body: { from_book_id: selected.id, to_book_id: linkTo } });
      setLinkTo('');
      invalidate('/api/constellation', '/api/folio/', '/api/home');
    } catch (e) {
      setMessage(e.message);
    }
  }

  const loading = graph.loading;
  const failed = Boolean(graph.error) && !graph.data;
  const settling = layout.status === 'running' && nodes.length > 0;

  return (
    <div className="sky-page">
      {positions && nodes.length > 0 && (
        <SkyCanvas
          nodes={nodes}
          threads={threads}
          positions={positions}
          selectedId={selectedId}
          litIds={litIds}
          themes={themes}
          onSelect={selectNode}
          onMoved={(id, x, y) => setMoved((m) => ({ ...m, [id]: [x, y] }))}
          describe={describe}
          settling={settling}
          fitKey={year ?? 'all'}
          controlRef={control}
        />
      )}

      {/* heads-up display */}
      <div className="sky-hud sky-hud-top">
        <div className="sky-title">
          <span className="eyebrow">Your reading life</span>
          <h1>The Constellation</h1>
          {nodes.length > 0 && (
            <SkySearch
              nodes={nodes}
              inputRef={searchInput}
              onBook={(id) => { setTagFilter(null); selectNode(id); }}
              onTag={(tag) => { setSelectedId(null); if (tag !== tagFilter) chooseTag(tag); }}
            />
          )}
        </div>
        <div className="sky-filters">
          <div className="pillrow" role="group" aria-label="Filter by year">
            <button type="button" className={`chip chip-small ${!year ? 'chip-on' : ''}`} onClick={() => chooseYear(null)}>All time</button>
            {years.map((y) => <button key={y} type="button" className={`chip chip-small ${year === y ? 'chip-on' : ''}`} onClick={() => chooseYear(y)}>{y}</button>)}
          </div>
          {(graph.data?.topTags || []).length > 0 && (
            <div className="pillrow" role="group" aria-label="Light up a theme">
              {graph.data.topTags.slice(0, 8).map((t) => (
                <button key={t.tag} type="button" className={`chip chip-small ${tagFilter === t.tag ? 'chip-on' : ''}`} aria-pressed={tagFilter === t.tag} onClick={() => chooseTag(t.tag)}>
                  {titleCase(t.tag)} <span className="num" style={{ opacity: 0.7 }}>{t.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {(message || (graph.error && graph.data)) && <div className="sky-note"><ErrorNote message={message || graph.error} /></div>}

      {(loading || (allNodes.length > 0 && !positions)) && (
        <div className="sky-center" role="status">
          <div className="pearls"><span className="pearl" /><span className="pearl pearl-rose" /><span className="pearl pearl-deep" /></div>
          <p>Gathering your stars…</p>
        </div>
      )}

      {/* A failed load is not an empty sky: say so, and let the reader try again. */}
      {failed && (
        <div className="sky-center" role="alert">
          <h2>The sky did not load</h2>
          <p>{graph.error}</p>
          <button type="button" className="btn btn-glow" onClick={graph.reload}>Try again</button>
        </div>
      )}

      {!loading && !graph.error && allNodes.length === 0 && (
        <div className="sky-center">
          <h2>The sky is empty</h2>
          <p>Shelve a few books and tag them. Books that share a tag are joined by a thread of light.</p>
          <Link className="btn btn-glow" href="/discover">Find a book</Link>
        </div>
      )}

      {!loading && allNodes.length > 0 && year && nodes.length === 0 && (
        <div className="sky-center">
          <h2>No books finished in {year}</h2>
          <p>Choose another year, or look at all of your time.</p>
          <button type="button" className="btn btn-glow" onClick={() => chooseYear(null)}>All time</button>
        </div>
      )}

      {nodes.length > 0 && positions && (
        <div className="sky-hud sky-hud-bottom">
          <div className="sky-legend">
            <span className="row"><i className="lg lg-solid" />Your ribbon</span>
            <span className="row"><i className="lg lg-dash" />Shared tag</span>
            <span className="row"><span className="pearl" style={{ width: 12, height: 12 }} />Bigger pearl, higher rating</span>
            {settling && <span className="row" role="status">Settling your stars…</span>}
          </div>
          <div className="sky-controls">
            <button type="button" className="sky-round" onClick={() => control.current?.zoomBy(1 / 1.3)} aria-label="Zoom out">−</button>
            <button type="button" className="sky-round" onClick={() => control.current?.zoomBy(1.3)} aria-label="Zoom in">+</button>
            <button type="button" className="sky-round sky-round-wide" onClick={() => control.current?.fit(true)}>Fit</button>
            <button type="button" className="sky-round sky-round-wide" aria-expanded={nextOpen} onClick={() => { setSelectedId(null); setNextOpen((open) => !open); }}>Next reads</button>
          </div>
        </div>
      )}

      {nextOpen && !selected && (
        <aside className="sky-panel" aria-label="Next for your sky">
          <button type="button" className="sky-close" onClick={() => setNextOpen(false)} aria-label="Close">×</button>
          <NextForSky heading onTheme={chooseTag} />
        </aside>
      )}

      {selected && (
        <aside className="sky-panel" aria-label={`${selected.title} details`}>
          <button type="button" className="sky-close" onClick={() => setSelectedId(null)} aria-label="Close">×</button>
          <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
            <Cover book={{ title: selected.title, cover_url: selected.coverUrl, author: selected.author }} width={72} height={108} showAuthor={false} />
            <div className="stack" style={{ gap: 6, minWidth: 0 }}>
              {selected.status && <span className="eyebrow">{STATUS_LABELS[selected.status]}</span>}
              <h2 style={{ fontSize: 30 }}>{selected.title}</h2>
              <p className="muted" style={{ fontSize: 14 }}>{selected.author}</p>
              {selected.rating ? <PearlRating value={Number(selected.rating)} size={13} /> : null}
            </div>
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {selected.tags.length ? selected.tags.map((t) => <button key={t} type="button" className="tag" onClick={() => chooseTag(t)}>{t}</button>) : <span className="muted" style={{ fontSize: 13 }}>No tags yet</span>}
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <span className="eyebrow">Connected to</span>
            {connections.length === 0 && <span className="muted" style={{ fontSize: 14 }}>No threads yet. Share a tag with another book.</span>}
            {connections.map(({ node, type }) => (
              <button key={node.id} type="button" className="shelf-item" onClick={() => selectNode(node.id)}>
                <span className={`pearl ${type === 'manual' ? 'pearl-deep' : 'pearl-rose'}`} />
                {node.title}
                <span className="count">{THREAD_NAMES[type]}</span>
              </button>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 10 }}>
            <Link className="btn btn-primary btn-sm" href={`/book/${selected.id}`}>Open folio</Link>
          </div>
          {linkable.length > 0 && (
            <div className="field">
              <label htmlFor="thread">Draw a thread to</label>
              <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <BookPicker id="thread" books={linkable} value={linkTo} onChange={setLinkTo} placeholder="Search your books" />
                </div>
                <button type="button" className="btn btn-soft btn-sm" style={{ marginTop: 5 }} disabled={!linkTo} onClick={drawThread}>Draw</button>
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
