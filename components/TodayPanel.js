'use client';

import Link from 'next/link';
import { useState } from 'react';
import Cover from './Cover';
import { useToast } from './Feedback';
import { api } from '@/lib/client-api';
import { withLoggedPages, withStartedReading } from '@/lib/home-state';

const pagesLabel = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;

/** One book being read, with the quickest ways to say how far you got. */
function ReadingRow({ entry, today, changes, onFinish }) {
  const toast = useToast();
  const [custom, setCustom] = useState('');
  const { book } = entry;
  const total = book.pages || 0;
  const progress = Number(entry.progress || 0);
  const percent = total ? Math.min(100, Math.round((progress / total) * 100)) : 0;

  function log(n) {
    if (!n || n < 1) return;
    changes.apply(
      (home) => withLoggedPages(home, entry.book_id, n, today),
      async () => {
        const res = await api('/api/sessions', { method: 'POST', body: { book_id: entry.book_id, pages_read: n, session_date: today, today } });
        toast(`Logged ${pagesLabel(n)} in ${book.title}`, {
          action: {
            label: 'Undo',
            onClick: () =>
              changes.apply(
                (home) => withLoggedPages(home, entry.book_id, -n, today),
                () => api('/api/sessions', { method: 'DELETE', body: { id: res.data.id } })
              ),
          },
        });
        if (total && progress + n >= total) {
          toast('You reached the last page', { duration: 9000, action: { label: 'Finish the book', onClick: () => onFinish(entry) } });
        }
      }
    );
  }

  function submitCustom(event) {
    event.preventDefault();
    log(parseInt(custom, 10));
    setCustom('');
  }

  return (
    <div className="reading">
      <Link href={`/book/${entry.book_id}`} aria-label={`Open ${book.title}`}>
        <Cover book={book} width={56} height={84} showAuthor={false} />
      </Link>
      <div className="stack" style={{ gap: 6, minWidth: 0 }}>
        <Link className="reading-title" href={`/book/${entry.book_id}`}>{book.title}</Link>
        <span className="muted num" style={{ fontSize: 14 }}>{total ? `Page ${Math.round(progress)} of ${total} · ${percent}%` : `Page ${Math.round(progress)}`}</span>
        {total > 0 && (
          <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress in ${book.title}`}>
            <i style={{ width: `${percent}%` }} />
          </div>
        )}
        <div className="reading-actions">
          <button type="button" className="chip chip-small" onClick={() => log(10)} aria-label={`Log 10 pages in ${book.title}`}>+10</button>
          <button type="button" className="chip chip-small" onClick={() => log(25)} aria-label={`Log 25 pages in ${book.title}`}>+25</button>
          <form className="row" style={{ gap: 6 }} onSubmit={submitCustom}>
            <label className="sr-only" htmlFor={`log-${entry.id}`}>Pages read in {book.title}</label>
            <input id={`log-${entry.id}`} className="input input-small" style={{ width: 92 }} inputMode="numeric" placeholder="Pages" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} />
            <button className="btn btn-soft btn-sm" type="submit" disabled={!custom}>Log</button>
          </form>
          <button type="button" className="link-quiet" onClick={() => onFinish(entry)}>Finished</button>
        </div>
      </div>
    </div>
  );
}

/** What to start when nothing is being read. */
function UpNext({ items, today, changes }) {
  function start(item) {
    changes.apply(
      (home) => withStartedReading(home, item.book_id),
      () => api('/api/library', { method: 'PATCH', body: { id: item.id, status: 'reading', today } })
    );
  }
  if (items.length === 0) {
    return (
      <p className="muted" style={{ lineHeight: 1.6 }}>
        Nothing on the nightstand. <Link href="/library" style={{ fontWeight: 600 }}>Pick something from your library</Link> or <Link href="/discover" style={{ fontWeight: 600 }}>find a new book</Link>.
      </p>
    );
  }
  return (
    <div className="stack" style={{ gap: 0 }}>
      <span className="eyebrow" style={{ marginBottom: 6 }}>Up next</span>
      {items.map((item) => (
        <div key={item.id} className="reading">
          <Link href={`/book/${item.book_id}`} aria-label={`Open ${item.book.title}`}><Cover book={item.book} width={56} height={84} showAuthor={false} /></Link>
          <div className="row-between" style={{ alignItems: 'center', minWidth: 0 }}>
            <div className="stack" style={{ gap: 2, minWidth: 0 }}>
              <Link className="reading-title" href={`/book/${item.book_id}`}>{item.book.title}</Link>
              <span className="muted" style={{ fontSize: 14 }}>{item.book.author}</span>
            </div>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => start(item)}>Start reading</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The first three things to do, ticked off as they happen. */
function FirstSteps({ home }) {
  const a = home.analytics;
  const steps = [
    { done: home.stars.length > 0, title: 'Shelve your first book', text: 'Search by title, author or ISBN.', href: '/discover', action: 'Find a book' },
    { done: a.totalPages > 0 || a.currentlyReading.some((r) => Number(r.progress) > 0), title: 'Log a few pages', text: 'Open a book and say how far you got.', href: '/library', action: 'Open the library' },
    { done: home.inscriptions.length > 0, title: 'Write one line', text: 'A thought, a quote, a page number. Tag it and the threads begin.', href: '/journal/new', action: 'Inscribe' },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <h2 className="h-sec">Start your sky</h2>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s.title} className={`step ${s.done ? 'step-done' : ''} ${i === next ? 'step-next' : ''}`}>
            <span className={`pearl ${s.done ? 'pearl-deep' : 'pearl-hollow'}`} style={{ width: 22, height: 22 }} aria-hidden="true" />
            <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
              <strong>{s.title}{s.done ? <span className="sr-only"> (done)</span> : null}</strong>
              <span className="muted" style={{ fontSize: 14 }}>{s.text}</span>
            </span>
            {i === next && <Link className="btn btn-primary btn-sm" href={s.href}>{s.action}</Link>}
          </li>
        ))}
      </ol>
      <p className="muted" style={{ fontSize: 14 }}>Coming from Goodreads? <Link href="/profile#import" style={{ fontWeight: 600 }}>Import your library</Link> and your sky fills in at once.</p>
    </div>
  );
}

/**
 * The top of the signed-in home page: what you are reading right now with
 * one-tap logging, what to start next, and (for a new reader) the first steps.
 *
 * @param {object} props
 * @param {import('@/lib/types').HomeData} props.home
 * @param {string} props.today
 * @param {{ apply: Function }} props.changes the page's change queue (see useChanges)
 * @param {(entry: any) => void} props.onFinish called with a reading entry when its book is finished
 */
export default function TodayPanel({ home, today, changes, onFinish }) {
  const a = home.analytics;
  const reading = a.currentlyReading.slice(0, 3);
  const pagesToday = a.heatmapData[today]?.pages || 0;
  const fresh = home.stars.length === 0;

  if (fresh) return <section className="today"><FirstSteps home={home} /></section>;

  const showSteps = a.totalPages === 0 && home.inscriptions.length === 0 && a.currentlyReading.every((r) => !Number(r.progress));

  return (
    <section className="today" aria-label="Today">
      <div className="today-head">
        <h2 className="h-sec">Today</h2>
        <span className="today-line num">
          {pagesToday > 0 ? `${pagesLabel(pagesToday)} read` : 'Nothing logged yet'}
          {a.streak.current > 0 ? ` · ${a.streak.current}-day streak` : ''}
        </span>
      </div>
      {reading.length > 0 ? (
        <div className="stack" style={{ gap: 0 }}>
          {reading.map((entry) => <ReadingRow key={entry.id} entry={entry} today={today} changes={changes} onFinish={onFinish} />)}
        </div>
      ) : (
        <UpNext items={home.upNext} today={today} changes={changes} />
      )}
      {showSteps && <FirstSteps home={home} />}
    </section>
  );
}
