'use client';

import { useApi } from '@/lib/client-api';
import { useDebounced } from '@/lib/hooks';

/**
 * "These tags will join this book to ...": which other books already carry the
 * tags being chosen, so the threads show before they are made.
 *
 * @param {object} props
 * @param {string[]} props.tags the tags being considered
 * @param {string} [props.bookId] the book they are for (left out of the matches)
 * @param {string} [props.title]
 */
export default function ThreadsHint({ tags, bookId, title }) {
  const list = useDebounced(tags.join(','), 400);
  const path = list ? `/api/tags/preview?tags=${encodeURIComponent(list)}${bookId ? `&book_id=${bookId}` : ''}` : null;
  const { data } = useApi(path, { keepPreviousData: true });
  const matches = tags.length ? data?.data || [] : [];

  return (
    <p className="threads-hint" aria-live="polite">
      {matches.length > 0 ? (
        <>These tags will join <strong>{title || 'this book'}</strong> to {matches.map((m, i) => (
          <span key={m.id}>{i > 0 ? ', ' : ''}<em>{m.title}</em> ({m.shared.join(', ')})</span>
        ))}.</>
      ) : tags.length > 0 ? (
        'No other book shares these tags yet. This one would be a new star on its own.'
      ) : (
        'Tags are the threads between your books.'
      )}
    </p>
  );
}
