'use client';

import Link from 'next/link';
import { useState } from 'react';
import Cover from './Cover';
import { Skeleton } from './States';
import { api, invalidate, localToday, useApi } from '@/lib/client-api';
import { yearOf } from '@/lib/editions';

const WHY = {
  few: 'Shelve and tag a few more books, and ideas will appear here.',
  none: 'Nothing to suggest yet. As your library grows, this finds books that join its parts.',
  offline: 'The book catalogue did not answer. Try again in a little while.',
};

/**
 * "Next for your sky": books that would join two parts of the reader's sky that are not
 * joined yet, each with the two themes it joins. One tap puts one on the want-to-read shelf.
 *
 * @param {object} props
 * @param {boolean} [props.quiet] show nothing at all unless there is something to offer (on the Discover page)
 * @param {boolean} [props.heading] title it, when there is something to show
 * @param {(theme: string) => void} [props.onTheme] a theme was tapped (the sky lights it up)
 */
export default function NextForSky({ quiet = false, heading = false, onTheme }) {
  const next = useApi('/api/constellation/next', { revalidateOnFocus: false });
  const [added, setAdded] = useState({});
  const [error, setError] = useState(null);

  async function want(book) {
    setError(null);
    try {
      await api('/api/library', { method: 'POST', body: { book_id: book.id, status: 'want', today: localToday() } });
      setAdded((prev) => ({ ...prev, [book.id]: true }));
      invalidate('/api/library', '/api/home', '/api/folio/', '/api/analytics');
    } catch (e) {
      setError(e.message);
    }
  }

  const suggestions = next.data?.suggestions || [];
  if (quiet && (next.loading || next.error || suggestions.length === 0)) return null;

  const theme = (name) =>
    onTheme ? <button type="button" className="tag" onClick={() => onTheme(name)}>{name}</button> : <span className="tag tag-quiet">{name}</span>;

  return (
    <section className="next" aria-label="Next for your sky">
      {heading && (
        <div className="stack" style={{ gap: 6 }}>
          <h2 className="h-sec">Next for your sky</h2>
          <p className="muted" style={{ lineHeight: 1.6 }}>Books that would join two parts of your sky that are not joined yet.</p>
        </div>
      )}

      {next.loading && (
        <div className="stack" style={{ gap: 14 }} aria-busy="true">
          <span className="sr-only" role="status">Looking for ideas</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="row" style={{ gap: 14 }}><Skeleton w={56} h={84} r={6} /><div className="stack" style={{ gap: 8, flex: 1 }}><Skeleton w="70%" h={16} /><Skeleton w="45%" h={12} /><Skeleton w="60%" h={30} r={999} /></div></div>
          ))}
        </div>
      )}

      {next.error && !next.loading && (
        <div className="stack" style={{ gap: 8, alignItems: 'flex-start' }}>
          <p className="muted">Ideas did not load. {next.error}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={next.reload}>Try again</button>
        </div>
      )}

      {!next.loading && !next.error && suggestions.length === 0 && (
        <div className="stack" style={{ gap: 8, alignItems: 'flex-start' }}>
          <p className="muted" style={{ lineHeight: 1.6 }}>{WHY[next.data?.reason] || WHY.none}</p>
          {next.data?.reason === 'offline' && <button type="button" className="btn btn-soft btn-sm" onClick={next.reload}>Try again</button>}
        </div>
      )}

      {error && <p className="notice notice-error" role="alert">{error}</p>}

      {suggestions.length > 0 && (
        <ul className="next-list">
          {suggestions.map((s) => {
            const year = yearOf(s.publication_date);
            return (
              <li key={s.id} className="next-item">
                <Link href={`/book/${s.id}`} aria-label={`Open ${s.title}`} className="next-cover"><Cover book={s} width={56} height={84} showAuthor={false} /></Link>
                <div className="next-body">
                  <Link className="next-title" href={`/book/${s.id}`}>{s.title}</Link>
                  <span className="muted next-author">{[s.author, year].filter(Boolean).join(' · ')}</span>
                  <span className="next-joins">Joins {theme(s.joins[0])} and {theme(s.joins[1])}</span>
                  {added[s.id] ? (
                    <span className="shelved">✓ Want to read</span>
                  ) : (
                    <button type="button" className="btn btn-soft btn-sm next-want" onClick={() => want(s)}>Want to read</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
