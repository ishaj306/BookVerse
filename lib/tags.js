// @ts-check
/**
 * Tag logic, in pure functions. A book's tags are the quick tags put on the
 * book itself (table `book_tags`) together with the tags on its inscriptions.
 */

import { normalizeTag } from './validate.js';

/**
 * Where a tag on a book came from.
 * @typedef {'book' | 'inscription' | 'both'} TagSource
 */

/**
 * Every book's tags, with where each came from.
 *
 * @param {{ book_id: string, tag: string }[]} bookTagRows quick tags
 * @param {{ book_id: string, tags?: string[] | null }[]} journalRows inscriptions
 * @param {Set<string>} [only] ignore books that are not in this set (e.g. the library)
 * @returns {Map<string, Map<string, TagSource>>} book id -> tag -> source
 */
export function tagsByBook(bookTagRows, journalRows, only) {
  /** @type {Map<string, Map<string, TagSource>>} */
  const out = new Map();

  /** @param {string} bookId @param {string} raw @param {'book' | 'inscription'} source */
  const add = (bookId, raw, source) => {
    if (only && !only.has(bookId)) return;
    const tag = normalizeTag(raw);
    if (!tag) return;
    let tags = out.get(bookId);
    if (!tags) out.set(bookId, (tags = new Map()));
    const seen = tags.get(tag);
    tags.set(tag, !seen || seen === source ? source : 'both');
  };

  for (const row of bookTagRows) add(row.book_id, row.tag, 'book');
  for (const row of journalRows) for (const tag of row.tags || []) add(row.book_id, tag, 'inscription');
  return out;
}

/**
 * How many books carry each tag, most used first, optionally only tags that
 * start with `prefix`.
 *
 * @param {Map<string, Map<string, TagSource>>} byBook
 * @param {string} [prefix]
 * @returns {{ tag: string, count: number }[]}
 */
export function countTags(byBook, prefix = '') {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const tags of byBook.values()) {
    for (const tag of tags.keys()) {
      if (tag.startsWith(prefix)) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * Which tags to insert and which to delete to get from `current` to `desired`.
 *
 * @param {string[]} current
 * @param {string[]} desired
 */
export function diffTags(current, desired) {
  const have = new Set(current);
  const want = new Set(desired);
  return {
    add: desired.filter((t, i) => !have.has(t) && desired.indexOf(t) === i),
    remove: current.filter((t) => !want.has(t)),
  };
}

/**
 * Books that already carry any of `tags`, with the tags they share: what
 * "these tags will join this book to ..." is built from.
 *
 * @param {Map<string, Map<string, TagSource>>} byBook
 * @param {string[]} tags the tags being considered
 * @param {string} [excludeBookId] the book the tags are for
 * @param {number} [limit]
 * @returns {{ id: string, shared: string[] }[]}
 */
export function booksSharing(byBook, tags, excludeBookId, limit = 5) {
  const wanted = new Set(tags.map(normalizeTag).filter(Boolean));
  const out = [];
  for (const [id, own] of byBook) {
    if (id === excludeBookId) continue;
    const shared = [...own.keys()].filter((t) => wanted.has(t));
    if (shared.length > 0) out.push({ id, shared });
  }
  return out.sort((a, b) => b.shared.length - a.shared.length || a.id.localeCompare(b.id)).slice(0, limit);
}
