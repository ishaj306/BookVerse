// @ts-check
/**
 * Map one row of a Goodreads library export CSV onto BookVerse fields.
 */

import { normalizeTag } from './validate.js';

const SHELF_TO_STATUS = /** @type {Record<string, 'want' | 'reading' | 'read'>} */ ({
  'to-read': 'want',
  'currently-reading': 'reading',
  read: 'read',
});

/** Goodreads' own three shelves say where a book is, not what it is like, so they are not tags. */
const EXCLUSIVE_SHELVES = new Set(Object.keys(SHELF_TO_STATUS));

/** Goodreads wraps ISBNs like ="0123456789". */
export function cleanIsbn(/** @type {unknown} */ value) {
  const digits = String(value || '').replace(/[^0-9Xx]/g, '');
  return digits.length === 10 || digits.length === 13 ? digits.toUpperCase() : null;
}

/** "2023/05/14" -> "2023-05-14"; anything else -> null. */
export function cleanDate(/** @type {unknown} */ value) {
  const m = /^(\d{4})[/-](\d{2})[/-](\d{2})$/.exec(String(value || '').trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * The "Bookshelves" cell ("dark-academia, favorites, to-read") as tags: the
 * shelves a reader made themselves, with hyphens turned to spaces, minus
 * Goodreads' own three.
 *
 * @param {unknown} value
 * @returns {string[]}
 */
export function cleanShelves(value) {
  const out = [];
  for (const raw of String(value || '').split(',')) {
    const slug = raw.trim().toLowerCase();
    if (!slug || EXCLUSIVE_SHELVES.has(slug)) continue;
    const tag = normalizeTag(slug.replace(/-/g, ' '));
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

const ENTITIES = /** @type {Record<string, string>} */ ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' });

/**
 * Goodreads stores a review as a little HTML ("Loved it.<br/><br/>The ending…").
 * Turn it into plain text with paragraph breaks.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function cleanReview(value) {
  const text = String(value || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m])
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 10000);
  return text || null;
}

/**
 * @typedef {object} GoodreadsItem
 * @property {string} title
 * @property {string | null} author
 * @property {string | null} isbn
 * @property {'want' | 'reading' | 'read'} status
 * @property {number | null} rating
 * @property {number | null} pages
 * @property {string | null} finishedAt
 * @property {string | null} startedAt
 * @property {string[]} shelves your own shelves, as tags
 * @property {string | null} review what you wrote, as plain text
 * @property {string | null} dateAdded
 */

/**
 * @param {Record<string, string>} row
 * @returns {GoodreadsItem | null}
 */
export function mapGoodreadsRow(row) {
  const title = (row['Title'] || '').trim();
  if (!title) return null;

  const shelf = (row['Exclusive Shelf'] || '').trim().toLowerCase();
  const status = SHELF_TO_STATUS[shelf] || 'want';

  const rating = Number(row['My Rating']);
  const pages = parseInt(row['Number of Pages'], 10);

  return {
    title,
    author: (row['Author'] || '').trim() || null,
    isbn: cleanIsbn(row['ISBN13']) || cleanIsbn(row['ISBN']),
    status,
    rating: rating >= 1 && rating <= 5 ? rating : null,
    pages: Number.isFinite(pages) && pages > 0 ? pages : null,
    finishedAt: status === 'read' ? cleanDate(row['Date Read']) || cleanDate(row['Date Added']) : null,
    startedAt: status === 'reading' ? cleanDate(row['Date Added']) : null,
    shelves: cleanShelves(row['Bookshelves']),
    review: cleanReview(row['My Review']),
    dateAdded: cleanDate(row['Date Added']),
  };
}
