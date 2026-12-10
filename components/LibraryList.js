'use client';

import Link from 'next/link';
import Cover from './Cover';
import { PearlRating } from './ornaments';
import { STATUS_LABELS } from '@/lib/client-api';

/** "2025-03-01" as the reader's own short date, without letting the time zone move it a day. */
function dayLabel(value) {
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function whenOf(row) {
  if (row.status === 'read' && row.finished_at) return `Finished ${dayLabel(row.finished_at)}`;
  if (row.status === 'reading' && row.started_at) return `Started ${dayLabel(row.started_at)}`;
  return `Added ${dayLabel(row.created_at)}`;
}

/**
 * The library as a list: easy to scan when there are hundreds of books. Each row is
 * a link to the book; while `selecting`, it picks the book instead.
 *
 * @param {object} props
 * @param {object[]} props.rows library entries, each with its `book`
 * @param {boolean} [props.selecting]
 * @param {Set<string>} [props.selected] ids of the books picked
 * @param {(row: object) => void} [props.onToggle]
 */
export default function LibraryList({ rows, selecting = false, selected, onToggle }) {
  return (
    <ul className="lib-list">
      {rows.map((row) => {
        const book = row.book;
        if (!book) return null;
        const picked = selecting && Boolean(selected?.has(row.book_id));
        return (
          <li key={row.id} className={`lib-row ${picked ? 'lib-row-on' : ''}`}>
            {selecting && (
              <input type="checkbox" className="lib-check" checked={picked} onChange={() => onToggle?.(row)} aria-label={`Select ${book.title}`} />
            )}
            <Link
              href={`/book/${row.book_id}`}
              className="lib-main"
              onClick={(event) => {
                if (!selecting) return;
                event.preventDefault();
                onToggle?.(row);
              }}
            >
              {/* The title is read out beside it; the little cover is only a picture. */}
              <span aria-hidden="true" className="lib-cover"><Cover book={book} width={44} height={66} showAuthor={false} /></span>
              <span className="lib-text">
                <span className="lib-title">{book.title}</span>
                {book.author && <span className="muted lib-author">{book.author}</span>}
              </span>
            </Link>
            <span className="lib-status" data-status={row.status}>{STATUS_LABELS[row.status]}</span>
            <span className="lib-rating" role={row.rating ? 'img' : undefined} aria-label={row.rating ? `Rated ${row.rating} of 5` : undefined}>
              {row.rating ? <PearlRating value={row.rating} size={11} /> : null}
            </span>
            <span className="lib-pages num muted">{book.pages ? `${book.pages} pages` : ''}</span>
            <span className="lib-date num muted">{whenOf(row)}</span>
          </li>
        );
      })}
    </ul>
  );
}
