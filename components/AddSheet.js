'use client';

import Link from 'next/link';
import Modal from './Modal';
import { useApi } from '@/lib/client-api';

const Icon = ({ d }) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

const ICONS = {
  book: 'M5 4h4v16H5zM11 4h4v16h-4zM17 6l3 .8-3.6 13.2-3-.8z',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  pages: 'M6 3h9l3 3v15H6zM9 11h6M9 15h6',
};

/**
 * The centre "+" on the phone tab bar: the three things you do from anywhere.
 * Only asks for your current books once it is opened.
 */
export default function AddSheet({ open, onClose }) {
  const reading = useApi(open ? '/api/library?status=reading&limit=3' : null);
  const current = (reading.data?.data || []).filter((ub) => ub.book);

  return (
    <Modal open={open} onClose={onClose} title="Add to your sky" variant="sheet">
      <div className="stack" style={{ gap: 4 }}>
        {current.map((ub) => (
          <Link key={ub.id} className="action-row" href={`/book/${ub.book_id}#log`} onClick={onClose}>
            <span className="action-ic"><Icon d={ICONS.pages} /></span>
            <span><strong>Log pages</strong><span className="sub">{ub.book.title}</span></span>
          </Link>
        ))}
        {!reading.loading && current.length === 0 && (
          <Link className="action-row" href="/library" onClick={onClose}>
            <span className="action-ic"><Icon d={ICONS.pages} /></span>
            <span><strong>Log pages</strong><span className="sub">Start a book from your library first</span></span>
          </Link>
        )}
        <Link className="action-row" href="/journal/new" onClick={onClose}>
          <span className="action-ic"><Icon d={ICONS.pen} /></span>
          <span><strong>Inscribe a thought</strong><span className="sub">A feeling, a quote, a page number</span></span>
        </Link>
        <Link className="action-row" href="/discover" onClick={onClose}>
          <span className="action-ic"><Icon d={ICONS.book} /></span>
          <span><strong>Add a book</strong><span className="sub">Search by title, author or ISBN</span></span>
        </Link>
      </div>
    </Modal>
  );
}
