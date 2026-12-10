'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Bookcase from '@/components/Bookcase';
import BulkBar from '@/components/BulkBar';
import { useConfirm, useToast } from '@/components/Feedback';
import LibraryList from '@/components/LibraryList';
import PageHead from '@/components/PageHead';
import { LibrarySkeleton } from '@/components/Skeletons';
import { Empty, ErrorNote, Failed, Loading } from '@/components/States';
import Tabs from '@/components/Tabs';
import { STATUSES, STATUS_LABELS, api, invalidate, localToday, useApi, useApiPages } from '@/lib/client-api';
import { useDebounced, useStoredChoice } from '@/lib/hooks';
import { LIBRARY_PAGE, LIBRARY_SORTS } from '@/lib/library-query';

const VIEWS = ['shelf', 'list'];
/** The server takes this many books in one bulk change. */
const CHUNK = 100;
const refreshAfterStatus = () => invalidate('/api/library', '/api/home', '/api/analytics', '/api/constellation', '/api/folio/', '/api/insights');

/** Run `change` over `items` a hundred at a time. */
async function inChunks(items, change) {
  for (let i = 0; i < items.length; i += CHUNK) await change(items.slice(i, i + CHUNK));
}

function Library() {
  const router = useRouter();
  const params = useSearchParams();
  const confirm = useConfirm();
  const toast = useToast();

  // What is on screen lives in the address, so Back returns to it and a view can be shared.
  const status = STATUSES.includes(params.get('status')) ? params.get('status') : 'all';
  const shelfId = params.get('shelf') || '';
  const q = (params.get('q') || '').trim();
  const sort = LIBRARY_SORTS.some((s) => s.id === params.get('sort')) ? params.get('sort') : 'recent';
  const [view, setView] = useStoredChoice('bv_library_view', VIEWS, 'shelf');

  const go = useCallback((changes) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (next.get('sort') === 'recent') next.delete('sort');
    if (next.get('status') === 'all') next.delete('status');
    const text = next.toString();
    router.replace(text ? `/library?${text}` : '/library', { scroll: false });
  }, [params, router]);

  // The search box follows what is typed, a moment after it stops.
  const [term, setTerm] = useState(q);
  const pushed = useRef(q);
  const settled = useDebounced(term, 250);
  useEffect(() => {
    const next = settled.trim();
    if (next !== pushed.current) {
      pushed.current = next;
      go({ q: next });
    }
  }, [settled, go]);
  // Back and Forward change the address under the box; follow it.
  useEffect(() => {
    if (q !== pushed.current) {
      pushed.current = q;
      setTerm(q);
    }
  }, [q]);

  const filters = useMemo(() => {
    const f = new URLSearchParams();
    if (status !== 'all') f.set('status', status);
    if (shelfId) f.set('shelf', shelfId);
    if (q) f.set('q', q);
    if (sort !== 'recent') f.set('sort', sort);
    return f.toString();
  }, [status, shelfId, q, sort]);

  // Books arrive a page at a time; the first page also brings the counts for the tabs.
  const list = useApiPages(
    (index) => `/api/library?${filters ? `${filters}&` : ''}limit=${LIBRARY_PAGE}&offset=${index * LIBRARY_PAGE}${index === 0 ? '&counts=1' : ''}`,
    { done: (page) => page.data.length === 0 || page.offset + page.data.length >= page.total, keepPrevious: true }
  );
  const shelves = useApi('/api/shelves');

  const rows = useMemo(() => list.pages.flatMap((page) => page.data), [list.pages]);
  const total = list.pages[0]?.total ?? 0;
  const counts = list.pages[0]?.counts;
  const shelfList = useMemo(() => shelves.data?.data || [], [shelves.data]);
  const activeShelf = shelfList.find((s) => s.id === shelfId) || null;
  const books = useMemo(() => rows.map((row) => row.book).filter(Boolean), [rows]);
  const filtered = Boolean(filters.replace(/(^|&)sort=[^&]*/, ''));
  const failed = Boolean(list.error) && list.pages.length === 0;
  const refreshing = list.validating && !list.loadingMore;

  const [adding, setAdding] = useState(false);
  const [newShelf, setNewShelf] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [message, setMessage] = useState(null);

  // Picking several books at once. What is picked is forgotten when the filters change.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [pickedFor, setPickedFor] = useState(filters);
  const [busy, setBusy] = useState(false);
  if (pickedFor !== filters) {
    setPickedFor(filters);
    setPicked(new Set());
  }
  const pickedRows = useMemo(() => rows.filter((row) => picked.has(row.book_id)), [rows, picked]);

  function toggleBook(bookId) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  }
  function finishSelecting() {
    setSelecting(false);
    setPicked(new Set());
  }
  useEffect(() => {
    if (!selecting) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setSelecting(false);
        setPicked(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting]);

  async function undoShelf(shelf, ids) {
    try {
      await inChunks(ids, (part) => api(`/api/shelves/${shelf.id}/books`, { method: 'DELETE', body: { book_ids: part } }));
      invalidate('/api/shelves', '/api/library', '/api/folio/');
      toast(`Taken off “${shelf.name}” again`);
    } catch (e) {
      setMessage(e.message);
    }
  }

  async function addToShelf(shelf) {
    const ids = [...picked];
    if (!ids.length) return;
    setBusy(true);
    setMessage(null);
    try {
      const added = [];
      await inChunks(ids, async (part) => {
        const result = await api(`/api/shelves/${shelf.id}/books`, { method: 'POST', body: { book_ids: part } });
        added.push(...result.added);
      });
      invalidate('/api/shelves', '/api/library', '/api/folio/');
      toast(
        added.length ? `Added ${added.length} ${added.length === 1 ? 'book' : 'books'} to “${shelf.name}”` : `Those books were already on “${shelf.name}”`,
        added.length ? { action: { label: 'Undo', onClick: () => undoShelf(shelf, added) } } : undefined
      );
      finishSelecting();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function addToNewShelf(name) {
    setBusy(true);
    setMessage(null);
    try {
      const made = await api('/api/shelves', { method: 'POST', body: { name } });
      invalidate('/api/shelves');
      await addToShelf({ id: made.data.id, name: made.data.name });
    } catch (e) {
      setMessage(e.message);
      setBusy(false);
    }
  }

  async function changeStatus(next) {
    const ids = pickedRows.map((row) => row.id);
    if (!ids.length) return;
    const label = STATUS_LABELS[next];
    const ok = await confirm({
      title: `Mark ${ids.length} ${ids.length === 1 ? 'book' : 'books'} as “${label}”?`,
      body: next === 'read' ? 'Books without a finish date are dated today.' : next === 'reading' ? 'Books without a start date are dated today.' : 'Their dates stay as they are.',
      confirmLabel: 'Change them',
    });
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      await inChunks(ids, (part) => api('/api/library', { method: 'PATCH', body: { ids: part, status: next, today: localToday() } }));
      refreshAfterStatus();
      toast(`Marked ${ids.length} ${ids.length === 1 ? 'book' : 'books'} as “${label}”`);
      finishSelecting();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function createShelf(event) {
    event.preventDefault();
    if (!newShelf.trim()) return;
    try {
      await api('/api/shelves', { method: 'POST', body: { name: newShelf } });
      setNewShelf('');
      setAdding(false);
      setMessage(null);
      invalidate('/api/shelves');
    } catch (e) {
      setMessage(e.message);
    }
  }

  async function renameShelf(event) {
    event.preventDefault();
    const name = renaming.trim();
    if (!name || !activeShelf) return;
    try {
      await api('/api/shelves', { method: 'PATCH', body: { id: activeShelf.id, name } });
      setRenaming(null);
      setMessage(null);
      invalidate('/api/shelves');
    } catch (e) {
      setMessage(e.message);
    }
  }

  async function deleteShelf() {
    const ok = await confirm({
      title: `Delete “${activeShelf.name}”?`,
      body: 'The shelf goes away. The books on it stay in your library.',
      confirmLabel: 'Delete shelf',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api('/api/shelves', { method: 'DELETE', body: { id: activeShelf.id } });
      toast(`Deleted ${activeShelf.name}`);
      go({ shelf: '' });
      invalidate('/api/shelves');
    } catch (e) {
      setMessage(e.message);
    }
  }

  const tabs = [{ id: 'all', label: 'All', count: counts?.all }, ...STATUSES.map((s) => ({ id: s, label: STATUS_LABELS[s], count: counts?.[s] }))];

  return (
    <div className="page">
      <PageHead eyebrow="Your manuscript" title="The Library">
        <Link className="btn btn-primary btn-sm" href="/discover">Add a book</Link>
      </PageHead>

      <ErrorNote message={(list.pages.length > 0 && list.error) || shelves.error || message} />

      {list.loading && list.pages.length === 0 ? <LibrarySkeleton /> : failed ? (
        <Failed title="Your library did not load" message={list.error} onRetry={list.reload} />
      ) : (
        <>
          <Tabs items={tabs} value={status} onChange={(id) => go({ status: id })} label="Filter by reading status" />

          <div className="lib-tools">
            <div className="search lib-search" role="search">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
              <input type="search" aria-label="Search your library by title or author" placeholder="Search your library" value={term} onChange={(e) => setTerm(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="lib-sort">Sort the library</label>
            <select id="lib-sort" className="shelve-select lib-sort" value={sort} onChange={(e) => go({ sort: e.target.value })}>
              {LIBRARY_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <div className="lib-view" role="group" aria-label="How the books are shown">
              <button type="button" className={`chip chip-small ${view === 'shelf' ? 'chip-on' : 'chip-outline'}`} aria-pressed={view === 'shelf'} onClick={() => setView('shelf')}>Shelf</button>
              <button type="button" className={`chip chip-small ${view === 'list' ? 'chip-on' : 'chip-outline'}`} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
            </div>
            <button type="button" className={`chip chip-small ${selecting ? 'chip-on' : 'chip-outline'}`} aria-pressed={selecting} onClick={() => (selecting ? finishSelecting() : setSelecting(true))}>
              Select
            </button>
          </div>

          <div className="pillrow pillrow-scroll" role="group" aria-label="Filter by shelf">
            <span className="eyebrow" style={{ marginRight: 4 }}>Shelves</span>
            <button type="button" className={`chip chip-small ${!shelfId ? 'chip-on' : ''}`} aria-pressed={!shelfId} onClick={() => { go({ shelf: '' }); setRenaming(null); }}>All books</button>
            {shelfList.map((s) => (
              <button key={s.id} type="button" className={`chip chip-small ${shelfId === s.id ? 'chip-on' : ''}`} aria-pressed={shelfId === s.id} onClick={() => { go({ shelf: shelfId === s.id ? '' : s.id }); setRenaming(null); }}>
                {s.name} <span className="num" style={{ opacity: 0.7 }}>{s.book_count}</span>
              </button>
            ))}
            {adding ? (
              <form className="row" style={{ gap: 6 }} onSubmit={createShelf}>
                <label className="sr-only" htmlFor="new-shelf">New shelf name</label>
                <input id="new-shelf" className="input input-small" autoFocus placeholder="Shelf name" value={newShelf} onChange={(e) => setNewShelf(e.target.value)} maxLength={80} />
                <button className="btn btn-soft btn-sm" type="submit">Add</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setAdding(false)}>Cancel</button>
              </form>
            ) : (
              <button type="button" className="chip chip-small chip-outline" onClick={() => setAdding(true)}>+ New shelf</button>
            )}
          </div>

          {activeShelf && (
            <div className="row-between" style={{ alignItems: 'center' }}>
              {renaming === null ? (
                <h2 className="h-sec">{activeShelf.name}</h2>
              ) : (
                <form className="row" style={{ gap: 6 }} onSubmit={renameShelf}>
                  <label className="sr-only" htmlFor="rename-shelf">Shelf name</label>
                  <input id="rename-shelf" className="input input-small" autoFocus maxLength={80} value={renaming} onChange={(e) => setRenaming(e.target.value)} />
                  <button className="btn btn-soft btn-sm" type="submit" disabled={!renaming.trim()}>Save</button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setRenaming(null)}>Cancel</button>
                </form>
              )}
              {renaming === null && (
                <div className="row" style={{ gap: 4 }}>
                  <button type="button" className="link-quiet" onClick={() => setRenaming(activeShelf.name)}>Rename</button>
                  <button type="button" className="link-quiet" onClick={deleteShelf}>Delete shelf</button>
                </div>
              )}
            </div>
          )}

          <div className={refreshing ? 'is-refreshing' : undefined} aria-busy={refreshing}>
            {rows.length === 0 ? (
              !filtered ? (
                <Empty title="No books yet" text="Search for your first book, or import your Goodreads library from your profile." href="/discover" action="Find a book" />
              ) : q ? (
                <Empty title={`Nothing matches “${q}”`} text="Check the spelling, or search by a different word from the title or the author.">
                  <button type="button" className="btn btn-soft" onClick={() => { setTerm(''); go({ q: '' }); }}>Clear the search</button>
                </Empty>
              ) : (
                <Empty
                  title={activeShelf && status === 'all' ? 'This shelf is empty' : 'Nothing here'}
                  text={activeShelf && status === 'all' ? 'Open any book and choose this shelf, or use Select to put several on it at once.' : 'Try another status or shelf.'}
                />
              )
            ) : (
              <>
                <p className="muted lib-count" role="status">
                  {rows.length < total ? `Showing ${rows.length} of ${total} books` : `${total} ${total === 1 ? 'book' : 'books'}`}
                  {q ? ` for “${q}”` : ''}
                </p>
                {view === 'list' ? (
                  <LibraryList rows={rows} selecting={selecting} selected={picked} onToggle={(row) => toggleBook(row.book_id)} />
                ) : (
                  <Bookcase books={books} hrefFor={(b) => `/book/${b.id}`} selecting={selecting} selected={picked} onToggle={(book) => toggleBook(book.id)} />
                )}
                {!list.finished && (
                  <div className="more-row">
                    <button type="button" className="btn btn-soft" onClick={list.loadMore} disabled={list.loadingMore}>
                      {list.loadingMore ? 'Fetching more…' : `Show more books`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {selecting && (
        <BulkBar
          count={picked.size}
          loaded={rows.length}
          shelves={shelfList}
          busy={busy}
          onSelectAll={() => setPicked(new Set(rows.map((row) => row.book_id)))}
          onShelf={addToShelf}
          onNewShelf={addToNewShelf}
          onStatus={changeStatus}
          onDone={finishSelecting}
        />
      )}
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<div className="page"><Loading variant="shelf" /></div>}>
      <Library />
    </Suspense>
  );
}
