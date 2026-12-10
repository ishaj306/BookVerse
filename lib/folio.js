// @ts-check
/** Strongest kind of thread first. */
/** @type {Record<string, number>} */
const RANK = { manual: 3, shared_tag: 2, shared_genre: 1 };

/**
 * The books a given book is joined to, for its page: one thread per
 * neighbour (the strongest kind wins), best first, at most `limit`.
 *
 * @param {{ connection_type: string, label?: string|null, weight?: number|string|null,
 *           from_book_id: string, to_book_id: string,
 *           from_book?: { id: string, title: string }|null, to_book?: { id: string, title: string }|null }[]} rows
 *        book_connections rows with both ends' books embedded
 * @param {string} id the book whose page this is
 * @param {number} [limit]
 * @returns {{ id: string, title: string, type: string, label: string|null }[]}
 */
export function pickThreads(rows, id, limit = 8) {
  const best = new Map();
  for (const row of rows) {
    const other = row.from_book_id === id ? row.to_book : row.from_book;
    if (!other?.id || other.id === id) continue;
    const rank = RANK[row.connection_type] || 0;
    const weight = Number(row.weight) || 0;
    const prev = best.get(other.id);
    if (!prev || rank > prev.rank || (rank === prev.rank && weight > prev.weight)) {
      best.set(other.id, { id: other.id, title: other.title, type: row.connection_type, label: row.label ?? null, rank, weight });
    }
  }
  return [...best.values()]
    .sort((a, b) => b.rank - a.rank || b.weight - a.weight || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map(({ rank: _rank, weight: _weight, ...thread }) => thread);
}

/**
 * The threads on a book's page: the ribbons the reader drew first, then the books it
 * shares the most tags with (one thread per book, the ribbon winning where both apply).
 *
 * @param {{ id: string, title: string, label?: string | null }[]} ribbons
 * @param {{ id: string, title: string, shared: string[] }[]} nearby
 * @param {number} [limit]
 * @returns {{ id: string, title: string, type: string, label: string | null }[]}
 */
export function mergeThreads(ribbons, nearby, limit = 8) {
  const out = ribbons.map((r) => ({ id: r.id, title: r.title, type: 'manual', label: r.label ?? null }));
  const seen = new Set(out.map((t) => t.id));
  for (const book of nearby) {
    if (seen.has(book.id)) continue;
    seen.add(book.id);
    out.push({ id: book.id, title: book.title, type: 'shared_tag', label: book.shared.join(', ') });
  }
  return out.slice(0, limit);
}
