// @ts-check
/**
 * Server-side pieces of the Goodreads import, as pure functions: checking
 * what a browser sent, and turning matched books into rows to insert.
 *
 * @typedef {import('./goodreads.js').GoodreadsItem} GoodreadsItem
 */

import { cleanIsbn } from './goodreads.js';
import { isDateString, normalizeTag } from './validate.js';

const STATUSES = ['want', 'reading', 'read'];

/** @param {unknown} v */
const date = (v) => (typeof v === 'string' && isDateString(v) ? v : null);

/**
 * The browser reads the CSV and sends already-mapped rows. Never trust them:
 * rebuild each one field by field, with limits.
 *
 * @param {any} raw
 * @returns {GoodreadsItem | null}
 */
export function sanitizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 300) : '';
  if (!title) return null;

  const shelves = [];
  for (const s of Array.isArray(raw.shelves) ? raw.shelves : []) {
    const tag = typeof s === 'string' ? normalizeTag(s) : '';
    if (tag && !shelves.includes(tag)) shelves.push(tag);
    if (shelves.length >= 12) break;
  }

  const review = typeof raw.review === 'string' ? raw.review.trim().slice(0, 10000) : '';
  const pages = Number(raw.pages);

  return {
    title,
    author: typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim().slice(0, 200) : null,
    isbn: cleanIsbn(raw.isbn),
    status: STATUSES.includes(raw.status) ? raw.status : 'want',
    rating: Number.isInteger(raw.rating) && raw.rating >= 1 && raw.rating <= 5 ? raw.rating : null,
    pages: Number.isInteger(pages) && pages > 0 && pages < 100000 ? pages : null,
    finishedAt: date(raw.finishedAt),
    startedAt: date(raw.startedAt),
    shelves,
    review: review || null,
    dateAdded: date(raw.dateAdded),
  };
}

/**
 * Rows to insert for a set of imported books: the library rows, one tag per
 * custom shelf, and one inscription per written review. Every row carries the
 * import's id, so the import can be taken back in one go.
 *
 * @param {{ userId: string, importId: string | null, matched: { item: GoodreadsItem, book: { id: string, pages?: number | null } }[] }} input
 */
export function buildImportRows({ userId, importId, matched }) {
  /** @type {Record<string, any>[]} */ const userBooks = [];
  /** @type {Record<string, any>[]} */ const tags = [];
  /** @type {Record<string, any>[]} */ const journal = [];

  for (const { item, book } of matched) {
    /** @type {Record<string, any>} */
    const row = { user_id: userId, book_id: book.id, status: item.status };
    if (item.rating) row.rating = item.rating;
    if (item.startedAt) row.started_at = item.startedAt;
    if (item.finishedAt) row.finished_at = item.finishedAt;
    const pages = item.pages || book.pages;
    if (item.status === 'read' && pages) row.progress = pages;
    if (importId) row.import_id = importId;
    userBooks.push(row);

    for (const tag of item.shelves) {
      tags.push({ user_id: userId, book_id: book.id, tag, ...(importId ? { import_id: importId } : {}) });
    }

    if (item.review) {
      // Dated when it was read (or added), so the journal's timeline is the reader's own.
      const when = item.finishedAt || item.dateAdded;
      journal.push({
        user_id: userId,
        book_id: book.id,
        content: item.review,
        tags: [],
        ...(when ? { created_at: `${when}T12:00:00.000Z` } : {}),
        ...(importId ? { import_id: importId } : {}),
      });
    }
  }
  return { userBooks, tags, journal };
}

/**
 * Keep the first row for each book (two Goodreads rows can match one book).
 *
 * @template {{ book: { id: string } }} T
 * @param {T[]} matched
 * @returns {T[]}
 */
export function uniqueByBook(matched) {
  const seen = new Set();
  return matched.filter((m) => (seen.has(m.book.id) ? false : (seen.add(m.book.id), true)));
}
