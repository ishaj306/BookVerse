'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Cover from '@/components/Cover';
import { useConfirm, useToast } from '@/components/Feedback';
import FinishSheet from '@/components/FinishSheet';
import MiniSky from '@/components/MiniSky';
import Reveal from '@/components/Reveal';
import { FolioSkeleton } from '@/components/Skeletons';
import { Empty, ErrorNote, Failed } from '@/components/States';
import Tabs from '@/components/Tabs';
import TagEditor from '@/components/TagEditor';
import TagLink from '@/components/TagLink';
import { Glasses, PearlRating } from '@/components/ornaments';
import { STATUSES, STATUS_LABELS, api, invalidate, localToday, titleCase, useApi, useChanges } from '@/lib/client-api';
import { editionLine, readerEditionOptions } from '@/lib/editions';
import { withProgress, withRating, withShelf, withStatus, withTag, withoutInscription, withoutSession, withoutTag } from '@/lib/folio-state';
import { useDocumentTitle } from '@/lib/hooks';

const formatDay = (date) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const pagesLabel = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;

/** What shows a book's state besides this page: the library, the home page, the sky, the shelves. */
const refreshAround = () => invalidate('/api/library', '/api/home', '/api/analytics', '/api/constellation', '/api/shelves', '/api/insights');

export default function Folio() {
  const { id } = useParams();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const key = `/api/folio/${id}`;
  const folio = useApi(key);
  const known = useApi('/api/tags');

  const [pages, setPages] = useState('');
  const [onPage, setOnPage] = useState('');
  const [newShelf, setNewShelf] = useState(null);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [message, setMessage] = useState(null);

  const data = folio.data;
  const b = data?.book;
  const entry = data?.entry;
  const inscriptions = data?.inscriptions || [];
  const shelfList = data?.shelves || [];
  const recentSessions = data?.sessions || [];
  const connected = data?.threads || [];
  useDocumentTitle(b?.title);
  const facts = useMemo(() => readerEditionOptions(), []);

  // Changes show at once and go to the server in order; the page then settles on what is stored.
  const onError = useCallback((error) => setMessage(error.message), []);
  const changes = useChanges(key, { onError, onSettled: refreshAround });

  // "Log pages" in the + sheet links here with #log: take the reader straight to the box.
  // Wait until the form is on screen.
  const formReady = Boolean(b) && Boolean(entry);
  useEffect(() => {
    if (!formReady || window.location.hash !== '#log') return;
    const box = document.getElementById('pages');
    box?.scrollIntoView({ block: 'center' });
    box?.focus();
  }, [formReady]);

  async function setStatus(status) {
    setMessage(null);
    if (entry) {
      changes.apply(
        (current) => withStatus(current, status, localToday()),
        () => api('/api/library', { method: 'PATCH', body: { id: entry.id, status, today: localToday() } })
      );
      if (status === 'read' && entry.status !== 'read') setFinishing(true);
      return;
    }
    // First time on the shelves: wait for the server, which makes the library row.
    setAdding(true);
    try {
      await api('/api/library', { method: 'POST', body: { book_id: id, status, today: localToday() } });
      await folio.mutate();
      refreshAround();
      if (status === 'read') setFinishing(true);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setAdding(false);
    }
  }

  const rate = (rating) =>
    changes.apply(
      (current) => withRating(current, rating || null),
      () => api('/api/library', { method: 'PATCH', body: { id: entry.id, rating: rating || null } })
    );

  // ----- reading sessions: every change can be taken back -----

  async function postSession(body) {
    const res = await api('/api/sessions', { method: 'POST', body: { book_id: id, session_date: localToday(), today: localToday(), ...body } });
    return res.data.id;
  }

  /** Take a session back. The page it added comes off at once, whether or not the list has caught up with it yet. */
  const undoSession = (sessionId, pagesRead) =>
    changes.apply(
      (current) =>
        current?.sessions.some((s) => s.id === sessionId)
          ? withoutSession(current, sessionId)
          : withProgress(current, Number(current?.entry?.progress || 0) - pagesRead),
      () => api('/api/sessions', { method: 'DELETE', body: { id: sessionId } })
    );

  /** Reaching the last page is the moment to close the book: offer it, do not force it. */
  function offerFinish(newProgress) {
    if (!total || newProgress < total || entry?.status !== 'reading') return;
    toast('You reached the last page', { duration: 9000, action: { label: 'Finish the book', onClick: () => setStatus('read') } });
  }

  function logSession(event) {
    event.preventDefault();
    const n = parseInt(pages, 10);
    if (!n || n < 1) return;
    setPages('');
    changes.apply(
      (current) => withProgress(current, Number(current?.entry?.progress || 0) + n),
      async () => {
        const sessionId = await postSession({ pages_read: n });
        toast(`Logged ${pagesLabel(n)}`, { action: { label: 'Undo', onClick: () => undoSession(sessionId, n) } });
        offerFinish(progress + n);
      }
    );
  }

  /** "I'm on page 212": work out the difference, so streaks and the heatmap stay honest. */
  function setCurrentPage(event) {
    event.preventDefault();
    const n = parseInt(onPage, 10);
    const was = Math.round(Number(entry?.progress || 0));
    if (Number.isNaN(n) || n < 0 || n === was) return;
    if (b?.pages && n > b.pages) {
      setMessage(`This edition has ${b.pages} pages.`);
      return;
    }
    setOnPage('');
    changes.apply(
      (current) => withProgress(current, n),
      async () => {
        if (n > was) {
          const sessionId = await postSession({ pages_read: n - was });
          toast(`Now on page ${n}`, { action: { label: 'Undo', onClick: () => undoSession(sessionId, n - was) } });
          offerFinish(n);
        } else {
          await api('/api/library', { method: 'PATCH', body: { id: entry.id, progress: n } });
          toast(`Moved back to page ${n}`, {
            action: {
              label: 'Undo',
              onClick: () => changes.apply((current) => withProgress(current, was), () => api('/api/library', { method: 'PATCH', body: { id: entry.id, progress: was } })),
            },
          });
        }
      }
    );
  }

  function removeSession(s) {
    changes.apply(
      (current) => withoutSession(current, s.id),
      async () => {
        await api('/api/sessions', { method: 'DELETE', body: { id: s.id } });
        toast('Session removed', {
          action: {
            label: 'Undo',
            onClick: () =>
              changes.apply(
                (current) => withProgress(current, Number(current?.entry?.progress || 0) + (s.pages_read || 0)),
                () => postSession({ pages_read: s.pages_read, duration_minutes: s.duration_minutes, session_date: s.session_date })
              ),
          },
        });
      }
    );
  }

  // ----- shelves -----

  // ----- quick tags: the request works out the list when it runs, so two quick taps cannot overwrite each other -----

  const quickTags = (current) => (current?.tags || []).filter((t) => t.source !== 'inscription').map((t) => t.tag);
  const saveTags = (current) => api('/api/book-tags', { method: 'PUT', body: { book_id: id, tags: quickTags(current) } });
  const addTag = (tag) => changes.apply((current) => withTag(current, tag), saveTags);
  const removeTag = (tag) => changes.apply((current) => withoutTag(current, tag), saveTags);

  const toggleShelf = (shelf) =>
    changes.apply(
      (current) => withShelf(current, shelf.id, !shelf.has_book),
      () => api(`/api/shelves/${shelf.id}/books`, { method: shelf.has_book ? 'DELETE' : 'POST', body: { book_id: id } })
    );

  async function createShelf(event) {
    event.preventDefault();
    const name = (newShelf || '').trim();
    if (!name) return;
    setMessage(null);
    try {
      const created = await api('/api/shelves', { method: 'POST', body: { name } });
      await api(`/api/shelves/${created.data.id}/books`, { method: 'POST', body: { book_id: id } });
      setNewShelf(null);
      await folio.mutate();
      invalidate('/api/shelves');
    } catch (e) {
      setMessage(e.message);
    }
  }

  // ----- removing things, with a proper question first -----

  async function removeInscription(inscriptionId) {
    const ok = await confirm({
      title: 'Delete this inscription?',
      body: 'Its tags stop joining this book to others. This cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    changes.apply(
      (current) => withoutInscription(current, inscriptionId),
      () => api('/api/journal', { method: 'DELETE', body: { id: inscriptionId } })
    );
  }

  async function removeBook() {
    if (!entry) return;
    const ok = await confirm({
      title: 'Remove this book?',
      body: `“${b.title}” leaves your library and its threads are cut. Your inscriptions are kept, and come back if you add the book again.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    setAdding(true);
    try {
      await api('/api/library', { method: 'DELETE', body: { id: entry.id } });
      toast(`Removed ${b.title}`);
      refreshAround();
      router.push('/library');
    } catch (e) {
      setMessage(e.message);
      setAdding(false);
    }
  }

  if (folio.loading) {
    return <div className="page"><FolioSkeleton /></div>;
  }
  if (folio.status === 404) {
    return <div className="page"><Empty title="Book not found" text="It may have been removed." href="/library" action="Back to the library" /></div>;
  }
  if (!b) {
    return <div className="page"><Failed title="This book did not load" message={folio.error} onRetry={folio.reload} /></div>;
  }

  const total = b.pages || 0;
  const edition = editionLine(b, facts);
  const progress = Number(entry?.progress || 0);
  const percent = total ? Math.min(100, Math.round((progress / total) * 100)) : 0;
  const statusTabs = STATUSES.map((s) => ({ id: s, label: STATUS_LABELS[s] }));

  return (
    <div className="page">
      <Link href="/library" className="link-back">← The Library</Link>
      <ErrorNote message={message || (data && folio.error)} />

      <div className="folio">
        <div className="folio-cover">
          <div className="folio-book"><Cover book={b} fill interactive priority /></div>
          <div className="folio-ledge">
            <div className="ledge wood" />
            <div className="folio-glasses"><Glasses width={72} /></div>
          </div>
        </div>

        <div className="stack" style={{ gap: 26 }}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="eyebrow">Folio{b.genres?.[0] ? ` · ${titleCase(b.genres[0])}` : ''}{b.publication_date ? ` · ${b.publication_date.slice(0, 4)}` : ''}</span>
            <h1 className="folio-title">{b.title}</h1>
            <p className="folio-author">{b.author}</p>
            {edition && <p className="muted folio-edition">{edition}</p>}
          </div>

          <div className="stack" style={{ gap: 14 }}>
            <Tabs items={statusTabs} value={entry?.status} onChange={setStatus} label="Reading status" variant="radio" disabled={adding} />
            {entry ? (
              <div className="row">
                <PearlRating value={Number(entry.rating || 0)} onChange={rate} />
                <span className="num muted" style={{ fontWeight: 600, fontSize: 14 }}>{entry.rating ? `${entry.rating} · your rating` : 'Rate this book'}</span>
              </div>
            ) : (
              <p className="muted">Choose a status to add this book to your library.</p>
            )}
          </div>

          {entry && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="row-between" style={{ alignItems: 'baseline' }}>
                <span className="eyebrow">Progress</span>
                <span className="num" style={{ fontWeight: 700, color: 'var(--rose-deep)' }}>
                  {total ? `Page ${Math.round(progress)} of ${total} · ${percent}%` : `Page ${Math.round(progress)}`}
                </span>
              </div>
              {total > 0 && (
                <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
                  <i style={{ width: `${percent}%` }} />
                  <b className="pearl pearl-deep" style={{ left: `${percent}%` }} />
                </div>
              )}
              <form className="row wrap" onSubmit={logSession}>
                <label className="sr-only" htmlFor="pages">Pages read today</label>
                <input id="pages" className="input input-small" style={{ maxWidth: 190 }} inputMode="numeric" placeholder="Pages read today" value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, ''))} />
                <button className="btn btn-primary btn-sm" type="submit" disabled={!pages}>Log a session</button>
                <Link className="btn btn-soft btn-sm" href={`/journal/new?book=${id}`}>Inscribe a thought</Link>
              </form>
              <form className="row wrap" onSubmit={setCurrentPage}>
                <label className="muted" htmlFor="on-page" style={{ fontSize: 14, fontWeight: 600 }}>Or I am on page</label>
                <input id="on-page" className="input input-small" style={{ maxWidth: 110 }} inputMode="numeric" value={onPage} onChange={(e) => setOnPage(e.target.value.replace(/\D/g, ''))} />
                <button className="btn btn-ghost btn-sm" type="submit" disabled={!onPage}>Update</button>
              </form>
              {recentSessions.length > 0 && (
                <div className="stack" style={{ gap: 4 }}>
                  <span className="eyebrow">Recent sessions</span>
                  <div className="session-list">
                    {recentSessions.map((s) => (
                      <div key={s.id} className="session">
                        <span className="num" style={{ fontWeight: 600 }}>{s.pages_read ? pagesLabel(s.pages_read) : `${s.duration_minutes} min`}</span>
                        <span className="when">{formatDay(s.session_date)}</span>
                        <button type="button" className="link-quiet" onClick={() => removeSession(s)} aria-label={`Remove the session on ${formatDay(s.session_date)}`}>Remove</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {entry && (
            <div className="stack" style={{ gap: 10 }}>
              <span className="eyebrow">Shelves</span>
              <div className="pillrow" role="group" aria-label="Shelves this book is on">
                {shelfList.map((s) => (
                  <button key={s.id} type="button" className={`chip chip-small ${s.has_book ? 'chip-on' : 'chip-outline'}`} aria-pressed={s.has_book} onClick={() => toggleShelf(s)}>
                    {s.has_book ? '✓ ' : ''}{s.name}
                  </button>
                ))}
                {newShelf === null ? (
                  <button type="button" className="chip chip-small chip-outline" onClick={() => setNewShelf('')}>+ New shelf</button>
                ) : (
                  <form className="row" style={{ gap: 6 }} onSubmit={createShelf}>
                    <label className="sr-only" htmlFor="folio-new-shelf">New shelf name</label>
                    <input id="folio-new-shelf" className="input input-small" autoFocus maxLength={80} placeholder="Shelf name" value={newShelf} onChange={(e) => setNewShelf(e.target.value)} />
                    <button className="btn btn-soft btn-sm" type="submit" disabled={!newShelf.trim()}>Add</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setNewShelf(null)}>Cancel</button>
                  </form>
                )}
              </div>
              {shelfList.length === 0 && newShelf === null && <p className="muted" style={{ fontSize: 14 }}>Shelves are your own groupings, like “Autumn, gently”.</p>}
            </div>
          )}

          {entry && (
            <div className="stack" style={{ gap: 10 }}>
              <span className="eyebrow">Tags</span>
              <TagEditor tags={data.tags} suggestions={known.data?.data || []} onAdd={addTag} onRemove={removeTag} linkTags />
              <p className="muted" style={{ fontSize: 13 }}>Books that share a tag are joined by a thread in your sky.</p>
            </div>
          )}

          {b.description && <p className="folio-blurb">{b.description.replace(/<[^>]+>/g, '')}</p>}
          {entry?.finished_at && <p className="muted" style={{ fontSize: 14 }}>Finished {new Date(`${entry.finished_at}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.</p>}
        </div>
      </div>

      {entry && (
        <>
          <Reveal className="stack" style={{ gap: 6 }}>
            <div className="row-between" style={{ alignItems: 'baseline', marginBottom: 12 }}>
              <h2 className="h-sec">Your inscriptions</h2>
              <Link className="link-arrow" href={`/journal/new?book=${id}`} style={{ fontWeight: 600 }}>New inscription</Link>
            </div>
            {inscriptions.length === 0 ? (
              <p className="muted" style={{ padding: '14px 0' }}>Nothing written yet. What did this book make you think?</p>
            ) : (
              <div>
                {inscriptions.map((e) => (
                  <article key={e.id} className="entry">
                    <div className="stack" style={{ gap: 4 }}>
                      <span style={{ fontWeight: 600 }}>{new Date(e.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                      {e.page_number ? <span className="muted" style={{ fontSize: 13 }}>Page {e.page_number}</span> : null}
                    </div>
                    <div className="stack" style={{ gap: 10 }}>
                      {e.quote && <p className="quote">{e.quote}</p>}
                      {e.content && <p style={{ lineHeight: 1.65, maxWidth: '62ch' }}>{e.content}</p>}
                      <div className="row wrap" style={{ gap: 6 }}>
                        {(e.tags || []).map((t) => <TagLink key={t} tag={t} />)}
                        <button type="button" className="link-quiet" onClick={() => removeInscription(e.id)} aria-label="Delete this inscription">Delete</button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Reveal>

          <Reveal className="stack" style={{ gap: 16 }}>
            <div className="row-between" style={{ alignItems: 'baseline' }}>
              <h2 className="h-sec">Threads</h2>
              <Link className="link-arrow" href="/constellation" style={{ fontWeight: 600 }}>Open the whole sky</Link>
            </div>
            {connected.length === 0 ? (
              <p className="muted">Tag your inscriptions and this book will start to join up with others.</p>
            ) : (
              <MiniSky center={{ id, title: b.title }} neighbors={connected} />
            )}
          </Reveal>

          <button type="button" className="link-quiet" style={{ alignSelf: 'flex-start' }} onClick={removeBook} disabled={adding}>Remove from library</button>
        </>
      )}

      <FinishSheet open={finishing} onClose={() => setFinishing(false)} book={b} entry={entry} />
    </div>
  );
}
