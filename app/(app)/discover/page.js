'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Cover from '@/components/Cover';
import NextForSky from '@/components/NextForSky';
import PageHead from '@/components/PageHead';
import { DiscoverSkeleton } from '@/components/Skeletons';
import { Empty, ErrorNote, Failed, Loading } from '@/components/States';
import { STATUSES, STATUS_LABELS, api, invalidate, localToday, titleCase, useApiPages } from '@/lib/client-api';
import { editionLine, readerEditionOptions } from '@/lib/editions';
import { addBatch } from '@/lib/search-rank';

const SUGGESTIONS = ['gothic', 'slow burn romance', 'mythology', 'poetry', 'dark academia', 'classics'];

/** One result: the cover, what the book is, and the other editions it comes in. */
function Result({ book, index, status, onShelve, facts }) {
  const line = editionLine(book, facts);
  const others = book.editions || [];
  return (
    <figure className="book-fig rise" style={{ animationDelay: `${index < 15 ? index * 45 : 0}ms` }}>
      <Link href={`/book/${book.owned_id || book.id}`} aria-label={`Open ${book.title}`}>
        <Cover book={book} fill interactive priority={index < 5} />
      </Link>
      <figcaption>
        <h3>{book.title}</h3>
        <span className="muted">{book.author}{book.genres?.[0] ? ` · ${titleCase(book.genres[0])}` : ''}</span>
        {line && <span className="muted edition-line">{line}</span>}
        {status ? (
          <span className="shelved">✓ {STATUS_LABELS[status]}</span>
        ) : (
          <>
            <label className="sr-only" htmlFor={`shelve-${book.id}`}>Shelve {book.title}</label>
            <select id={`shelve-${book.id}`} className="shelve-select" defaultValue="" onChange={(e) => e.target.value && onShelve(book, e.target.value)}>
              <option value="" disabled>Shelve as…</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </>
        )}
        {others.length > 0 && (
          <details className="editions">
            <summary>{others.length === 1 ? 'Another edition' : `${book.edition_count - 1} other editions`}</summary>
            <ul>
              {others.map((edition) => (
                <li key={edition.id}>
                  <Link href={`/book/${edition.id}`}>{editionLine(edition, facts) || 'Another edition'}</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </figcaption>
    </figure>
  );
}

function Discover() {
  const router = useRouter();
  const params = useSearchParams();
  const q = (params.get('q') || '').trim();
  const [input, setInput] = useState(q);
  const [added, setAdded] = useState({});
  const [message, setMessage] = useState(null);
  const field = useRef(null);

  // Each batch of results says where the next one starts; each result already says whether it is on the reader's shelves.
  const search = useApiPages(
    (index, previous) => (q.length >= 2 ? `/api/books/search?q=${encodeURIComponent(q)}${index > 0 ? `&after=${previous.next}` : ''}` : null),
    { done: (page) => page.next === null, keepPrevious: true }
  );
  const books = useMemo(() => search.pages.reduce((all, page) => addBatch(all, page.books), []), [search.pages]);
  const degraded = search.pages.some((page) => page.degraded);
  const facts = useMemo(() => readerEditionOptions(), []);
  const failed = Boolean(search.error) && search.pages.length === 0;

  // Back and Forward change the address under the box; the box follows it.
  const [boxFor, setBoxFor] = useState(q);
  if (boxFor !== q) {
    setBoxFor(q);
    setInput(q);
  }

  // "/" jumps to the search box from anywhere on the page, as it does on most sites.
  useEffect(() => {
    function onKey(event) {
      const el = event.target;
      const typing = el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        field.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function submit(event) {
    event.preventDefault();
    const next = input.trim();
    if (next.length >= 2) router.push(`/discover?q=${encodeURIComponent(next)}`);
  }

  async function shelve(book, status) {
    setMessage(null);
    try {
      await api('/api/library', { method: 'POST', body: { book_id: book.id, status, today: localToday() } });
      setAdded((prev) => ({ ...prev, [book.id]: status }));
      invalidate('/api/library', '/api/home', '/api/analytics', '/api/constellation', '/api/folio/');
    } catch (e) {
      setMessage(e.message);
    }
  }

  return (
    <div className="page">
      <PageHead eyebrow="Discover" title={<>Find your next <em className="accent">chapter</em></>} />

      <form className="big-search" onSubmit={submit} role="search">
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        <input ref={field} aria-label="Search by title, author or ISBN" placeholder="A title, an author, an ISBN…" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-primary btn-sm" type="submit">Search</button>
      </form>

      <div className="pillrow pillrow-scroll" aria-label="Ideas to start with">
        <span className="eyebrow" style={{ marginRight: 4 }}>Try</span>
        {SUGGESTIONS.map((s) => (
          <Link key={s} className="chip chip-small chip-outline" href={`/discover?q=${encodeURIComponent(s)}`}>{s}</Link>
        ))}
      </div>

      {failed && <Failed title="The search did not go through" message={search.error} onRetry={search.reload} />}
      {!failed && search.error && <ErrorNote message={search.error} />}
      <ErrorNote message={message} />

      {!q && (
        <>
          <Empty title="What are you in the mood for?" text="Search for a title, an author or an ISBN. Books you find are saved, so the next search is instant." />
          <NextForSky quiet heading />
        </>
      )}

      {q && search.loading && search.pages.length === 0 && <DiscoverSkeleton />}

      {q && !search.loading && !search.error && books.length === 0 && (
        <Empty title="No books found" text="Try a different spelling, or search by author or ISBN." />
      )}

      {books.length > 0 && (
        <div aria-busy={search.validating && !search.loadingMore} className={search.validating && !search.loadingMore ? 'is-refreshing' : undefined}>
          <p className="muted" style={{ fontSize: 14, marginBottom: 18 }} role="status">
            {books.length} {books.length === 1 ? 'book' : 'books'} for “{q}”
            {search.pages[0]?.source === 'openlibrary' ? ' · from Open Library' : ''}
            {degraded ? ' · one of the catalogues did not answer, so some books may be missing' : ''}
          </p>
          <div className="masonry">
            {books.map((book, i) => (
              <Result key={book.id} book={book} index={i} status={added[book.id] || book.user_status} onShelve={shelve} facts={facts} />
            ))}
          </div>
          <div className="more-row">
            {search.finished ? (
              <p className="muted" style={{ fontSize: 14 }}>That is everything we found for “{q}”.</p>
            ) : (
              <button type="button" className="btn btn-soft" onClick={search.loadMore} disabled={search.loadingMore}>
                {search.loadingMore ? 'Looking for more…' : 'Show more books'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<div className="page"><Loading /></div>}>
      <Discover />
    </Suspense>
  );
}
