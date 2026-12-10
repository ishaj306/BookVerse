'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Cover from './Cover';
import { useToast } from './Feedback';
import Modal from './Modal';
import TagEditor from './TagEditor';
import ThreadsHint from './ThreadsHint';
import { PearlRating } from './ornaments';
import { api, invalidate, localToday, useApi } from '@/lib/client-api';

/** Everything that shows a finished book: its page, the library, home, the sky, the tags. */
const refreshAll = () => invalidate('/api/folio/', '/api/library', '/api/home', '/api/analytics', '/api/constellation', '/api/tags', '/api/insights', '/api/journal');

function FinishForm({ book, entry, onClose }) {
  const router = useRouter();
  const toast = useToast();
  const known = useApi('/api/tags');
  const today = localToday();

  const [rating, setRating] = useState(Number(entry?.rating || 0));
  const [note, setNote] = useState('');
  const [tags, setTags] = useState([]);
  const [date, setDate] = useState(entry?.finished_at || today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api(`/api/books/${book.id}/finish`, {
        method: 'POST',
        body: { rating: rating || null, finished_at: date || today, note, tags, today },
      });
      refreshAll();
      onClose();
      toast(`“${book.title}” joined your sky`, { action: { label: 'See it', onClick: () => router.push('/constellation') } });
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }

  return (
    <form className="stack" style={{ gap: 20 }} onSubmit={save}>
      <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Cover book={book} width={64} height={96} showAuthor={false} />
        <p className="muted" style={{ lineHeight: 1.6, alignSelf: 'center' }}>
          A few seconds now makes this book part of the pattern. Everything here is optional.
        </p>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <span className="eyebrow">How was it?</span>
        <PearlRating value={rating} onChange={setRating} size={32} />
      </div>

      <div className="field">
        <label htmlFor="finish-note">One line to remember it by</label>
        <textarea id="finish-note" className="input" rows={2} maxLength={600} placeholder="What will stay with you?" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <div className="field">
        <label htmlFor="finish-tags">Tag it</label>
        <TagEditor
          id="finish-tags"
          tags={tags.map((tag) => ({ tag, source: 'book' }))}
          suggestions={known.data?.data || []}
          onAdd={(tag) => setTags((list) => (list.includes(tag) || list.length >= 20 ? list : [...list, tag]))}
          onRemove={(tag) => setTags((list) => list.filter((t) => t !== tag))}
          label="Add a tag"
        />
        <ThreadsHint tags={tags} bookId={book.id} title={book.title} />
      </div>

      <div className="field">
        <label htmlFor="finish-date">Finished on</label>
        <input id="finish-date" className="input input-small" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 200 }} />
      </div>

      {error && <div className="notice notice-error" role="alert">{error}</div>}

      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Not now</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Add to my sky'}</button>
      </div>
    </form>
  );
}

/**
 * The end of a book: a rating, one line, a few tags and the date, in one sheet.
 * The book is already marked read when this opens, so "Not now" loses nothing.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {{ id: string, title: string, author?: string | null, cover_url?: string | null } | null | undefined} props.book
 * @param {{ rating?: number | null, finished_at?: string | null } | null | undefined} [props.entry]
 */
export default function FinishSheet({ open, onClose, book, entry }) {
  return (
    <Modal open={open && Boolean(book)} onClose={onClose} title={book ? `You finished ${book.title}` : ''} variant="sheet">
      {book && <FinishForm book={book} entry={entry} onClose={onClose} />}
    </Modal>
  );
}
