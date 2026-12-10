// @ts-check
/**
 * The browser's half of a Goodreads import: read the file, say what importing
 * it would do (so the reader can look before anything is saved), and cut it
 * into pieces for the server. Pure functions.
 *
 * @typedef {import('./goodreads.js').GoodreadsItem} GoodreadsItem
 */

import { parseCsv } from './csv.js';
import { mapGoodreadsRow } from './goodreads.js';

/** How many books go to the server in one request. Small, so a slow lookup cannot time one out. */
export const CHUNK_SIZE = 20;

/**
 * @typedef {object} ImportPlan
 * @property {string | null} error set when the file is not a Goodreads export
 * @property {GoodreadsItem[]} items
 * @property {number} total
 * @property {number} skipped rows with no title
 * @property {{ read: number, reading: number, want: number }} byStatus
 * @property {number} rated
 * @property {number} reviews
 * @property {number} tagCount how many different shelves will become tags
 * @property {{ tag: string, count: number }[]} topTags
 * @property {GoodreadsItem[]} sample
 */

/**
 * @param {string} csvText
 * @returns {ImportPlan}
 */
export function planImport(csvText) {
  const rows = parseCsv(csvText);
  const empty = { items: [], total: 0, skipped: 0, byStatus: { read: 0, reading: 0, want: 0 }, rated: 0, reviews: 0, tagCount: 0, topTags: [], sample: [] };
  if (rows.length === 0) return { ...empty, error: 'That file is empty.' };
  if (!('Title' in rows[0])) return { ...empty, error: 'This does not look like a Goodreads export: there is no Title column. On Goodreads, choose My Books, Import and export, Export Library.' };

  /** @type {GoodreadsItem[]} */ const items = [];
  let skipped = 0;
  for (const row of rows) {
    const item = mapGoodreadsRow(row);
    if (item) items.push(item);
    else skipped++;
  }

  const byStatus = { read: 0, reading: 0, want: 0 };
  let rated = 0;
  let reviews = 0;
  /** @type {Map<string, number>} */ const tagCounts = new Map();
  for (const item of items) {
    byStatus[item.status]++;
    if (item.rating) rated++;
    if (item.review) reviews++;
    for (const tag of item.shelves) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  const topTags = [...tagCounts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 8);

  return { error: null, items, total: items.length, skipped, byStatus, rated, reviews, tagCount: tagCounts.size, topTags, sample: items.slice(0, 4) };
}

/**
 * @template T
 * @param {T[]} items
 * @param {number} [size]
 * @returns {T[][]}
 */
export function chunkItems(items, size = CHUNK_SIZE) {
  /** @type {T[][]} */ const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * The little sky shown while an import runs: the first books to arrive as
 * stars, and a thread between any two that share a tag.
 *
 * @param {{ id: string, title: string, tags?: string[] }[]} books
 * @param {number} [limit]
 */
export function skyPreview(books, limit = 11) {
  const stars = books.slice(0, limit);
  /** @type {{ source: string, target: string, type: string, weight: number }[]} */ const edges = [];
  for (let i = 0; i < stars.length; i++) {
    for (let j = i + 1; j < stars.length; j++) {
      const mine = new Set(stars[i].tags || []);
      const shared = (stars[j].tags || []).filter((t) => mine.has(t)).length;
      if (shared > 0) edges.push({ source: stars[i].id, target: stars[j].id, type: 'shared_tag', weight: shared });
    }
  }
  return { stars: stars.map(({ id, title }) => ({ id, title })), edges };
}
