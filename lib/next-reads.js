import { bridgePairs, pickSuggestions, subjectQuery } from './bridges.js';
import { cacheBooks } from './google-books.js';
import { normalizeOpenLibraryDoc, searchOpenLibrary } from './open-library.js';

/**
 * "Next for your sky": ask Open Library for books in two subjects the reader reads a lot of
 * but rarely together, and offer the best-known ones they do not have. The books offered are
 * saved in the shared cache so each can be opened and shelved.
 *
 * @param {{ title: string, author?: string | null, tags: string[], genres?: string[] }[]} nodes the reader's books
 * @param {import('@supabase/supabase-js').SupabaseClient} serviceClient
 * @param {{ openLibrary?: typeof searchOpenLibrary }} [options] a stand-in for the catalogue, for tests
 * @returns {Promise<{ suggestions: object[], reason: 'few' | 'none' | 'offline' | null }>}
 *          `reason` says why there is nothing to offer: too few books to see a gap, no gap or no
 *          answer worth giving, or the catalogue did not answer
 */
export async function findBridgeBooks(nodes, serviceClient, { openLibrary = searchOpenLibrary } = {}) {
  const pairs = bridgePairs(nodes);
  if (pairs.length === 0) return { suggestions: [], reason: nodes.length < 6 ? 'few' : 'none' };

  const settled = await Promise.allSettled(pairs.map((pair) => openLibrary(subjectQuery(pair.a, pair.b), 24, 0, { sort: 'rating' })));
  for (const result of settled) if (result.status === 'rejected') console.error('Open Library subject search failed:', result.reason?.message);

  const found = pairs.map((pair, i) => {
    const result = settled[i];
    return { pair, books: result.status === 'fulfilled' ? (result.value.docs || []).map(normalizeOpenLibraryDoc) : [] };
  });
  const picked = pickSuggestions(found, nodes);
  if (picked.length === 0) return { suggestions: [], reason: settled.every((r) => r.status === 'rejected') ? 'offline' : 'none' };

  // Only the columns of the cache go in; the ranking added a few of its own.
  const rows = picked.map(({ book }) => {
    const { edition_count: _count, editions: _editions, ...row } = book;
    return row;
  });
  const saved = await cacheBooks(rows, serviceClient);
  const idBySource = new Map(saved.map((b) => [b.source_id, b.id]));

  const suggestions = picked.flatMap(({ book, joins }) => {
    const id = idBySource.get(book.source_id);
    return id
      ? [{ id, title: book.title, author: book.author, cover_url: book.cover_url, pages: book.pages, publication_date: book.publication_date, genres: book.genres, joins }]
      : [];
  });
  return { suggestions, reason: suggestions.length ? null : 'none' };
}
