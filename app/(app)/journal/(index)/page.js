'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import Cover from '@/components/Cover';
import { useConfirm, useToast } from '@/components/Feedback';
import PageHead from '@/components/PageHead';
import { Empty, ErrorNote, Failed, Skeleton } from '@/components/States';
import TagEditor from '@/components/TagEditor';
import TagLink from '@/components/TagLink';
import { api, invalidate, useApi, useApiPages } from '@/lib/client-api';
import { useDebounced } from '@/lib/hooks';

const PAGE = 30;

/** Everything that shows inscriptions, tags or threads, once one has changed. */
const refreshAround = () => invalidate('/api/journal', '/api/folio/', '/api/home', '/api/constellation', '/api/tags', '/api/tag/', '/api/insights');

const monthOf = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** One inscription, with a way to change or remove it. */
function Entry({ entry, onDeleted }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(entry.content || '');
  const [quote, setQuote] = useState(entry.quote || '');
  const [tags, setTags] = useState(entry.tags || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const known = useApi(editing ? '/api/tags' : null);

  async function save(event) {
    event.preventDefault();
    if (!content.trim() && !quote.trim()) return setError('Write a thought or a quote.');
    setSaving(true);
    setError(null);
    try {
      await api('/api/journal', { method: 'PATCH', body: { id: entry.id, content, quote, tags } });
      refreshAround();
      setEditing(false);
      toast('Inscription saved');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="entry">
      <div className="stack" style={{ gap: 8 }}>
        {entry.book && <Link href={`/book/${entry.book_id}`} aria-label={`Open ${entry.book.title}`}><Cover book={entry.book} width={48} height={72} showAuthor={false} /></Link>}
        <Link href={`/book/${entry.book_id}`} style={{ fontWeight: 600 }}>{entry.book?.title || 'A book'}</Link>
        <span className="muted" style={{ fontSize: 13 }}>
          {new Date(entry.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          {entry.page_number ? ` · page ${entry.page_number}` : ''}
        </span>
      </div>

      {editing ? (
        <form className="stack" style={{ gap: 12 }} onSubmit={save}>
          <ErrorNote message={error} />
          <div className="field"><label htmlFor={`c-${entry.id}`}>Your thought</label><textarea id={`c-${entry.id}`} className="input" rows={4} maxLength={10000} value={content} onChange={(e) => setContent(e.target.value)} /></div>
          <div className="field"><label htmlFor={`q-${entry.id}`}>A line worth keeping</label><input id={`q-${entry.id}`} className="input" maxLength={2000} value={quote} onChange={(e) => setQuote(e.target.value)} /></div>
          <div className="field">
            <label htmlFor={`t-${entry.id}`}>Tags</label>
            <TagEditor
              id={`t-${entry.id}`}
              tags={tags.map((tag) => ({ tag, source: 'book' }))}
              suggestions={known.data?.data || []}
              onAdd={(tag) => setTags((list) => (list.includes(tag) || list.length >= 20 ? list : [...list, tag]))}
              onRemove={(tag) => setTags((list) => list.filter((t) => t !== tag))}
            />
          </div>
          <div className="row">
            <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {entry.quote && <p className="quote">{entry.quote}</p>}
          {entry.content && <p style={{ lineHeight: 1.65, maxWidth: '62ch', whiteSpace: 'pre-line' }}>{entry.content}</p>}
          <div className="row wrap" style={{ gap: 6 }}>
            {(entry.tags || []).map((t) => <TagLink key={t} tag={t} />)}
            <button type="button" className="link-quiet" onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className="link-quiet" onClick={() => onDeleted(entry)} aria-label="Delete this inscription">Delete</button>
          </div>
        </div>
      )}
    </article>
  );
}

function Journal() {
  const confirm = useConfirm();
  const params = useSearchParams();
  const tag = params.get('tag') || '';
  const [input, setInput] = useState(params.get('q') || '');
  const q = useDebounced(input.trim(), 350);
  const [message, setMessage] = useState(null);

  const tags = useApi('/api/tags');
  const list = useApiPages((index) => {
    const query = new URLSearchParams({ limit: String(PAGE), offset: String(index * PAGE) });
    if (tag) query.set('tag', tag);
    if (q.length >= 2) query.set('q', q);
    return `/api/journal?${query}`;
  });

  const entries = list.pages.flatMap((page) => page.data || []);
  const total = list.pages[0]?.total ?? 0;
  const filtered = Boolean(tag || q.length >= 2);

  async function remove(entry) {
    const ok = await confirm({ title: 'Delete this inscription?', body: 'Its tags stop joining this book to others. This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    try {
      await api('/api/journal', { method: 'DELETE', body: { id: entry.id } });
      refreshAround();
    } catch (e) {
      setMessage(e.message);
    }
  }

  // Group by month, as a journal reads.
  const rows = [];
  let month = null;
  for (const entry of entries) {
    const label = monthOf(entry.created_at);
    if (label !== month) rows.push({ heading: label });
    month = label;
    rows.push({ entry });
  }

  return (
    <div className="page">
      <PageHead eyebrow="Everything you have written" title="The Journal">
        <Link className="btn btn-primary btn-sm" href="/journal/new">Inscribe</Link>
      </PageHead>

      <div className="stack" style={{ gap: 14 }}>
        <div className="big-search" role="search">
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input aria-label="Search your inscriptions" type="search" placeholder="Search what you have written…" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        {(tags.data?.data || []).length > 0 && (
          <div className="pillrow pillrow-scroll" role="group" aria-label="Filter by tag">
            <span className="eyebrow" style={{ marginRight: 4 }}>Tags</span>
            <Link className={`chip chip-small ${!tag ? 'chip-on' : ''}`} href="/journal" aria-current={!tag ? 'true' : undefined}>All</Link>
            {tags.data.data.slice(0, 12).map((t) => (
              <Link key={t.tag} className={`chip chip-small ${tag === t.tag ? 'chip-on' : ''}`} href={`/journal?tag=${encodeURIComponent(t.tag)}`} aria-current={tag === t.tag ? 'true' : undefined}>
                {t.tag} <span className="num" style={{ opacity: 0.7 }}>{t.count}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <ErrorNote message={message} />

      {list.loading ? (
        <div className="stack" style={{ gap: 18 }} aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="stack" style={{ gap: 8 }}><Skeleton w={140} h={14} /><Skeleton w="85%" h={26} /><Skeleton w="60%" h={26} /></div>)}
        </div>
      ) : list.error && entries.length === 0 ? (
        <Failed title="Your journal did not load" message={list.error} onRetry={list.reload} />
      ) : entries.length === 0 ? (
        filtered ? (
          <Empty title="Nothing matches" text={tag ? `No inscription is tagged “${tag}”${q.length >= 2 ? ` and mentions “${q}”` : ''}.` : `No inscription mentions “${q}”.`} />
        ) : (
          <Empty title="Nothing written yet" text="Open a book and say what you thought. The first line is the hardest." href="/journal/new" action="Inscribe" />
        )
      ) : (
        <div>
          <p className="muted" style={{ fontSize: 14, marginBottom: 6 }}>{total} {total === 1 ? 'inscription' : 'inscriptions'}{filtered ? ' match' : ''}</p>
          {rows.map((row, i) =>
            row.heading ? (
              <h2 key={`h-${row.heading}`} className="eyebrow month-head" style={{ margin: '0 0 6px' }}>{row.heading}</h2>
            ) : (
              <Entry key={row.entry.id} entry={row.entry} onDeleted={remove} />
            )
          )}
          {entries.length < total && (
            <div className="center" style={{ padding: '28px 0 0', display: 'flex', justifyContent: 'center' }}>
              <button type="button" className="btn btn-soft" onClick={list.loadMore} disabled={list.validating}>{list.validating ? 'Loading…' : 'Load more'}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function JournalPage() {
  return (
    <Suspense fallback={<div className="page"><Skeleton w={300} h={60} r={10} /></div>}>
      <Journal />
    </Suspense>
  );
}
