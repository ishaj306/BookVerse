'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConfirm } from './Feedback';
import NightScene from './NightScene';
import Reveal from './Reveal';
import { ErrorNote } from './States';
import { api, invalidate } from '@/lib/client-api';
import { CHUNK_SIZE, chunkItems, planImport, skyPreview } from '@/lib/import-plan';

/** Everything an import changes: the shelves, the home page, the sky, the tags, the journal. */
const refreshAll = () => invalidate('/api/library', '/api/home', '/api/analytics', '/api/constellation', '/api/tags', '/api/journal', '/api/shelves', '/api/folio/', '/api/insights');

const STATUS_WORD = { read: 'read', reading: 'reading now', want: 'want to read' };

const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : '00000000-0000-4000-8000-' + Date.now().toString(16).padStart(12, '0').slice(-12));

/**
 * Bring a Goodreads library in. The file is read here in the browser, the
 * reader sees exactly what is in it, and only then is anything saved. The
 * books arrive a few at a time while a little sky fills in, and the whole
 * import can be taken back in one tap afterwards.
 */
export default function GoodreadsImport() {
  const confirm = useConfirm();
  const [phase, setPhase] = useState('idle'); // idle | preview | importing | done | undone
  const [plan, setPlan] = useState(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState(null);
  const [importId, setImportId] = useState(null);
  const [next, setNext] = useState(0); // the next batch to send
  const [tally, setTally] = useState({ imported: 0, already: 0, skipped: 0, failed: [], reviews: 0, tags: 0, books: [], undoSupported: true });
  const [removed, setRemoved] = useState(null);
  const stop = useRef(false);

  const batches = useMemo(() => chunkItems(plan?.items || []), [plan]);
  const sky = useMemo(() => skyPreview(tally.books), [tally.books]);

  // A link from the home page ("Import your library") lands here.
  useEffect(() => {
    if (window.location.hash === '#import') document.getElementById('import')?.scrollIntoView({ block: 'start' });
  }, []);

  async function onFile(event) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const result = planImport(await file.text());
      if (result.error) {
        setError(result.error);
      } else if (result.total === 0) {
        setError('There are no books in that file.');
      } else {
        setPlan(result);
        setFileName(file.name);
        setPhase('preview');
      }
    } catch {
      setError('That file could not be read.');
    }
    input.value = '';
  }

  /** Send batches from `from` onward. Safe to call again to carry on after an error. */
  async function run(id, from) {
    setPhase('importing');
    setError(null);
    stop.current = false;
    let i = from;
    try {
      for (; i < batches.length; i++) {
        if (stop.current) break;
        const res = await api('/api/import/goodreads', {
          method: 'POST',
          body: { rows: batches[i], import_id: id, final: i === batches.length - 1 },
        });
        setTally((t) => ({
          imported: t.imported + res.imported,
          already: t.already + res.alreadyInLibrary,
          skipped: t.skipped + res.skipped,
          failed: [...t.failed, ...res.failed],
          reviews: t.reviews + res.reviews,
          tags: t.tags + res.tags,
          books: [...t.books, ...res.books].slice(0, 40),
          undoSupported: t.undoSupported && res.undoSupported,
        }));
        setNext(i + 1);
      }
      if (stop.current && i < batches.length) {
        // Stopped early: still let the server draw the threads for what arrived.
        await api('/api/import/goodreads', { method: 'POST', body: { rows: [], import_id: id, final: true } }).catch(() => {});
      }
      refreshAll();
      setPhase('done');
    } catch (e) {
      setNext(i);
      setError(e.message);
      refreshAll();
      setPhase('paused');
    }
  }

  function start() {
    const id = newId();
    setImportId(id);
    setNext(0);
    setTally({ imported: 0, already: 0, skipped: 0, failed: [], reviews: 0, tags: 0, books: [], undoSupported: true });
    run(id, 0);
  }

  async function undo() {
    const ok = await confirm({
      title: 'Undo this import?',
      body: `This removes the ${tally.imported} ${tally.imported === 1 ? 'book' : 'books'} it added, with their tags and the inscriptions it wrote. Books you already had are not touched.`,
      confirmLabel: 'Undo the import',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const res = await api('/api/import/goodreads', { method: 'DELETE', body: { import_id: importId } });
      setRemoved(res);
      refreshAll();
      setPhase('undone');
    } catch (e) {
      setError(e.message);
    }
  }

  function reset() {
    setPlan(null);
    setError(null);
    setPhase('idle');
  }

  const total = plan?.total || 0;
  const done = Math.min(next * CHUNK_SIZE, total);
  const percent = total ? Math.round((done / total) * 100) : 0;

  return (
    <div id="import">
      <Reveal className="block stack" style={{ gap: 16 }}>
        <h2 className="h-sec">Bring your books from Goodreads</h2>

        {phase === 'idle' && (
          <>
            <p className="muted" style={{ lineHeight: 1.6, maxWidth: '56ch' }}>
              On Goodreads open My Books, choose Import and export, then Export Library. Choose that file here. You will see what is in it before anything is saved, and you can undo the import afterwards.
            </p>
            <label className="btn btn-soft" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
              Choose your CSV file
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={onFile} />
            </label>
          </>
        )}

        {phase === 'preview' && plan && (
          <div className="stack" style={{ gap: 16 }}>
            <p style={{ lineHeight: 1.6 }}>
              <strong className="num">{plan.total}</strong> books in <span className="muted">{fileName}</span>:{' '}
              {Object.entries(plan.byStatus).filter(([, n]) => n > 0).map(([s, n]) => `${n} ${STATUS_WORD[s]}`).join(', ')}.
            </p>
            <ul className="stack" style={{ gap: 6, paddingLeft: 20, margin: 0, lineHeight: 1.6 }}>
              <li><strong className="num">{plan.rated}</strong> have a rating, which becomes pearls.</li>
              <li><strong className="num">{plan.reviews}</strong> have a written review, which becomes an inscription, dated when you read it.</li>
              <li><strong className="num">{plan.tagCount}</strong> of your own shelves become tags, which is what joins books together in your sky.</li>
            </ul>
            {plan.topTags.length > 0 && (
              <div className="pillrow" aria-label="Your most used shelves">
                {plan.topTags.map((t) => <span key={t.tag} className="tag">{t.tag} <span className="num">{t.count}</span></span>)}
              </div>
            )}
            <div className="stack" style={{ gap: 2 }}>
              <span className="eyebrow">A few of them</span>
              {plan.sample.map((it, i) => (
                <div key={i} className="session" style={{ gap: 10 }}>
                  <span style={{ fontWeight: 600 }}>{it.title}</span>
                  <span className="when">{it.author}</span>
                  <span className="when" style={{ marginLeft: 'auto' }}>{STATUS_WORD[it.status]}{it.rating ? ` · ${it.rating}★` : ''}</span>
                </div>
              ))}
            </div>
            {plan.skipped > 0 && <p className="muted" style={{ fontSize: 14 }}>{plan.skipped} {plan.skipped === 1 ? 'row has' : 'rows have'} no title and will be skipped.</p>}
            <div className="row wrap">
              <button type="button" className="btn btn-primary" onClick={start}>Import {plan.total} {plan.total === 1 ? 'book' : 'books'}</button>
              <button type="button" className="btn btn-ghost" onClick={reset}>Choose another file</button>
            </div>
          </div>
        )}

        {(phase === 'importing' || phase === 'paused') && (
          <div className="stack" style={{ gap: 14 }}>
            <div className="import-sky" aria-hidden="true">
              <NightScene mode="compact" stars={sky.stars} edges={sky.edges} label="Your books arriving as stars" />
            </div>
            <div className="stack" style={{ gap: 8 }} role="status">
              <div className="meter" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Import progress">
                <i style={{ width: `${percent}%`, background: 'var(--rose)', transition: 'width 0.5s var(--ease)' }} />
              </div>
              <span className="muted num" style={{ fontSize: 14 }}>
                {done} of {total} books · {tally.imported} added{tally.already ? ` · ${tally.already} already on your shelves` : ''}
              </span>
            </div>
            <div className="row wrap">
              {phase === 'importing' ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { stop.current = true; }}>Stop here</button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => run(importId, next)}>Carry on</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhase('done')}>Stop here</button>
                </>
              )}
            </div>
          </div>
        )}

        {phase === 'done' && (
          <div className="stack" style={{ gap: 14 }}>
            <div className="import-sky" aria-hidden="true">
              <NightScene mode="compact" stars={sky.stars} edges={sky.edges} label="Your books as stars" />
            </div>
            <p style={{ lineHeight: 1.6 }} role="status">
              <strong className="num">{tally.imported}</strong> {tally.imported === 1 ? 'book was' : 'books were'} added
              {tally.reviews ? `, with ${tally.reviews} ${tally.reviews === 1 ? 'inscription' : 'inscriptions'}` : ''}
              {tally.tags ? ` and ${tally.tags} tags` : ''}.
              {tally.already ? ` ${tally.already} you already had ${tally.already === 1 ? 'was' : 'were'} left alone.` : ''}
            </p>
            {tally.failed.length > 0 && (
              <details className="notice">
                <summary style={{ cursor: 'pointer' }}>{tally.failed.length} {tally.failed.length === 1 ? 'book' : 'books'} could not be found</summary>
                <ul style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.8 }}>
                  {tally.failed.slice(0, 40).map((title, i) => (
                    <li key={i}>{title} <Link href={`/discover?q=${encodeURIComponent(title)}`} style={{ fontWeight: 600 }}>Search</Link></li>
                  ))}
                </ul>
              </details>
            )}
            {!tally.undoSupported && <p className="muted" style={{ fontSize: 14 }}>This import cannot be undone yet: run the database update 004 (see docs/GO-LIVE.md) before the next one.</p>}
            <div className="row wrap">
              <Link className="btn btn-primary" href="/constellation">Open your sky</Link>
              {tally.undoSupported && tally.imported > 0 && <button type="button" className="btn btn-ghost" onClick={undo}>Undo this import</button>}
              <button type="button" className="btn btn-soft" onClick={reset}>Import another file</button>
            </div>
          </div>
        )}

        {phase === 'undone' && (
          <div className="stack" style={{ gap: 14 }}>
            <p style={{ lineHeight: 1.6 }} role="status">
              The import is undone: {removed?.books ?? 0} {removed?.books === 1 ? 'book' : 'books'}, {removed?.tags ?? 0} tags and {removed?.reviews ?? 0} {removed?.reviews === 1 ? 'inscription' : 'inscriptions'} removed.
            </p>
            <button type="button" className="btn btn-soft" style={{ alignSelf: 'flex-start' }} onClick={reset}>Choose a file</button>
          </div>
        )}

        <ErrorNote message={error} />
      </Reveal>
    </div>
  );
}
