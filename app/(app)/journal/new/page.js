'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import BookPicker from '@/components/BookPicker';
import Cover from '@/components/Cover';
import { ComposerSkeleton } from '@/components/Skeletons';
import { Empty, ErrorNote, Failed } from '@/components/States';
import TagEditor from '@/components/TagEditor';
import ThreadsHint from '@/components/ThreadsHint';
import { Bow } from '@/components/ornaments';
import { api, invalidate, useApi } from '@/lib/client-api';
import { clearDraft, readDraft, writeDraft } from '@/lib/drafts';

function Composer() {
  const router = useRouter();
  const params = useSearchParams();
  const library = useApi('/api/library?limit=500');
  const known = useApi('/api/tags');

  const first = params.get('book') || '';
  const [bookId, setBookId] = useState(first);
  // A draft for the first book is picked up where the reader left off.
  const [draft] = useState(() => (typeof window === 'undefined' ? null : readDraft(first)));
  const [content, setContent] = useState(draft?.content || '');
  const [quote, setQuote] = useState(draft?.quote || '');
  const [page, setPage] = useState(draft?.page || '');
  const [tags, setTags] = useState(draft?.tags || []);
  const [linkId, setLinkId] = useState(draft?.linkId || '');
  const [kept, setKept] = useState(Boolean(draft));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const entries = library.data?.data || [];
  const loaded = entries.map((ub) => ub.book).filter(Boolean);
  // A library of more books than the page holds: the rest are found on the server as the reader types.
  const big = (library.data?.total ?? 0) > entries.length;
  const [remembered, setRemembered] = useState([]);
  const remember = (book) => book?.id && setRemembered((list) => (list.some((b) => b.id === book.id) ? list : [...list, book]));
  const missing = Boolean(bookId) && big && !loaded.some((b) => b.id === bookId) && !remembered.some((b) => b.id === bookId);
  const fetched = useApi(missing ? `/api/library?book_id=${bookId}&limit=1` : null);
  const books = [...loaded, ...remembered, ...(fetched.data?.data?.[0]?.book ? [fetched.data.data[0].book] : [])];
  const selected = books.find((b) => b.id === bookId);
  const search = useMemo(
    () => (big ? (text) => api(`/api/library?q=${encodeURIComponent(text)}&sort=title&limit=8`).then((result) => result.data.map((ub) => ub.book).filter(Boolean)) : undefined),
    [big]
  );

  // Keep what is being written, a moment after the last keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setKept(writeDraft(bookId, { content, quote, page, tags, linkId })), 600);
    return () => clearTimeout(timer);
  }, [bookId, content, quote, page, tags, linkId]);

  function pickBook(id, book) {
    remember(book);
    setBookId(id);
    const saved = readDraft(id);
    setContent(saved?.content || '');
    setQuote(saved?.quote || '');
    setPage(saved?.page || '');
    setTags(saved?.tags || []);
    setLinkId(saved?.linkId === id ? '' : saved?.linkId || '');
  }

  function addTag(tag) {
    setTags((list) => (list.includes(tag) || list.length >= 20 ? list : [...list, tag]));
  }

  function grow(event) {
    const el = event.target;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  async function save(event) {
    event?.preventDefault();
    setError(null);
    if (!bookId) return setError('Choose a book first.');
    if (!content.trim() && !quote.trim()) return setError('Write a thought or a quote.');

    setSaving(true);
    try {
      await api('/api/journal', {
        method: 'POST',
        body: { book_id: bookId, content, quote, page_number: page ? parseInt(page, 10) : null, tags },
      });
      if (linkId) {
        await api('/api/connections', { method: 'POST', body: { from_book_id: bookId, to_book_id: linkId } });
      }
      clearDraft(bookId);
      invalidate('/api/journal', '/api/home', '/api/folio/', '/api/constellation', '/api/tags', '/api/insights');
      router.push(`/book/${bookId}`);
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }

  if (library.loading) return <ComposerSkeleton />;
  if (library.error && !library.data) {
    return <div className="page"><Failed title="Your library did not load" message={library.error} onRetry={library.reload} /></div>;
  }
  if (entries.length === 0) {
    return <div className="page"><Empty title="Shelve a book first" text="Inscriptions belong to books in your library." href="/discover" action="Find a book" /></div>;
  }

  return (
    <div className="page page-narrow">
      <form className="stack" style={{ gap: 32 }} onSubmit={save} onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && save(e)}>
        <header className="row" style={{ gap: 20, alignItems: 'flex-end' }}>
          {selected && <Cover book={selected} width={68} height={102} />}
          <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
            <span className="eyebrow">New inscription</span>
            <h1 className="h-page" style={{ fontSize: 'clamp(34px, 5.5vw, 56px)' }}>{selected?.title || 'Choose a book'}</h1>
            {selected && <p className="muted">{selected.author}</p>}
          </div>
          <Bow width={72} sway />
        </header>

        <ErrorNote message={error} />

        <div className="field">
          <label htmlFor="book">Book</label>
          <BookPicker id="book" books={books} value={bookId} onChange={pickBook} onSearch={search} placeholder="Search your library" />
        </div>

        <div className="field">
          <label htmlFor="thought">Your thought</label>
          <textarea id="thought" className="write" rows={4} maxLength={10000} placeholder="What is on your mind?" value={content} onChange={(e) => setContent(e.target.value)} onInput={grow} />
        </div>

        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 140px', gap: 16 }}>
          <div className="field"><label htmlFor="quote">A line worth keeping</label><input id="quote" className="input" maxLength={2000} value={quote} onChange={(e) => setQuote(e.target.value)} /></div>
          <div className="field"><label htmlFor="page">Page</label><input id="page" className="input" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, ''))} /></div>
        </div>

        <div className="field">
          <label htmlFor="tags-box">Tags</label>
          <TagEditor
            id="tags-box"
            tags={tags.map((tag) => ({ tag, source: 'book' }))}
            suggestions={known.data?.data || []}
            onAdd={addTag}
            onRemove={(tag) => setTags((list) => list.filter((t) => t !== tag))}
            label="Add a tag"
          />
          <ThreadsHint tags={tags} bookId={bookId || undefined} title={selected?.title} />
        </div>

        <div className="field">
          <label htmlFor="link">This reminded me of</label>
          <BookPicker id="link" books={books.filter((b) => b.id !== bookId)} value={linkId} onChange={(id, book) => { remember(book); setLinkId(id); }} onSearch={search} placeholder="Search your library" noneLabel="No link" />
          <p className="muted" style={{ fontSize: 13 }}>Draw your own ribbon between two books. It shows as a bright, solid thread in your constellation.</p>
        </div>

        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          {kept && <span className="muted" style={{ fontSize: 13, marginRight: 'auto' }} role="status">Draft kept on this device</span>}
          <Link className="btn btn-ghost" href={bookId ? `/book/${bookId}` : '/library'}>Cancel</Link>
          <button className="btn btn-primary" type="submit" disabled={saving} style={{ padding: '0 44px' }}>{saving ? 'Inscribing…' : 'Inscribe'}</button>
        </div>
      </form>
    </div>
  );
}

export default function ComposerPage() {
  return (
    <Suspense fallback={<ComposerSkeleton />}>
      <Composer />
    </Suspense>
  );
}
