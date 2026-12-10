/**
 * The reader's constellation, as the server hands it over.
 *
 * Threads between books that share a tag or a genre are not stored: they are
 * worked out from the tags whenever they are needed (see `deriveEdges` in
 * lib/sky.js), so adding a tag never means rewriting thousands of rows. Only the
 * ribbons the reader drew themselves ("manual" connections) are stored.
 *
 * Where each star sits is kept too (migration 006), so the sky looks the same
 * every visit and a new book is placed among the old ones instead of everything
 * being laid out again.
 */

import { fetchBookTags } from './book-tags.js';
import { fetchAll, isMissingRelation } from './db.js';
import { allThreads, deriveEdges, nearestBooks } from './sky.js';
import { countTags, tagsByBook } from './tags.js';

/** Thread types an older version stored; they are ignored, and removed. */
const STORED_BEFORE = ['shared_tag', 'shared_genre'];

/** Every inscription's book and tags (all of them, not just the first thousand). */
const fetchJournalTags = (userId, supabase) =>
  fetchAll(() => supabase.from('journal_entries').select('book_id, tags').eq('user_id', userId).order('id'));

/**
 * The stars: every book in the library with its tags, and the ribbons the reader
 * has drawn between them.
 *
 * @returns {Promise<{ nodes: object[], manual: object[], topTags: { tag: string, count: number }[] }>}
 */
export async function loadSky(supabase, userId) {
  // The library rows come with each book attached, in one query.
  const [library, journal, quickTags, connections] = await Promise.all([
    fetchAll(() =>
      supabase
        .from('user_books')
        .select('book_id, status, rating, started_at, finished_at, book:book_cache(id, title, author, cover_url, genres, pages)')
        .eq('user_id', userId)
        .order('id')
    ),
    fetchJournalTags(userId, supabase),
    fetchBookTags(supabase, userId),
    fetchAll(() =>
      supabase
        .from('book_connections')
        .select('from_book_id, to_book_id, label')
        .eq('user_id', userId)
        .eq('connection_type', 'manual')
        .order('id')
    ),
  ]);

  const libraryRows = library.filter((ub) => ub.book);
  if (libraryRows.length === 0) return { nodes: [], manual: [], topTags: [] };

  const inLibrary = new Set(libraryRows.map((ub) => ub.book_id));
  // A book's tags: the ones put on the book itself and the ones on its inscriptions.
  const byBook = tagsByBook(quickTags, journal, inLibrary);

  const nodes = libraryRows.map((ub) => ({
    id: ub.book.id,
    title: ub.book.title,
    author: ub.book.author,
    coverUrl: ub.book.cover_url,
    pages: ub.book.pages,
    genres: ub.book.genres || [],
    tags: [...(byBook.get(ub.book.id)?.keys() ?? [])],
    status: ub.status || null,
    rating: ub.rating ?? null,
    startedAt: ub.started_at || null,
    finishedAt: ub.finished_at || null,
  }));

  const manual = connections
    .filter((c) => inLibrary.has(c.from_book_id) && inLibrary.has(c.to_book_id))
    .map((c) => ({ source: c.from_book_id, target: c.to_book_id, type: 'manual', label: c.label, weight: 1 }));

  return { nodes, manual, topTags: countTags(byBook).slice(0, 15) };
}

/**
 * Where the reader's stars were last put: { bookId: [x, y] }, or null if none are
 * saved (or the database has no room for them yet: migration 006).
 */
export async function fetchSkyLayout(supabase, userId) {
  const { data, error } = await supabase.from('users').select('sky_layout').eq('id', userId).maybeSingle();
  if (error) {
    if (isMissingRelation(error)) return null;
    throw error;
  }
  const positions = data?.sky_layout?.positions;
  return positions && typeof positions === 'object' ? positions : null;
}

/** Keep these places as the reader's sky. Throws a 42703 error if migration 006 has not been run. */
export async function saveSkyLayout(supabase, userId, positions) {
  const { error } = await supabase
    .from('users')
    .update({ sky_layout: { v: 1, positions, saved_at: new Date().toISOString() } })
    .eq('id', userId);
  if (error) throw error;
}

/** Forget the saved places: the next visit lays the sky out afresh. */
export async function resetSkyLayout(supabase, userId) {
  const { error } = await supabase.from('users').update({ sky_layout: null }).eq('id', userId);
  if (error) throw error;
}

/**
 * Remove threads an older version stored for shared tags and genres. They are no
 * longer read, and a big library had a great many of them.
 */
export async function purgeStoredThreads(supabase, userId) {
  try {
    const { count, error } = await supabase
      .from('book_connections')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .in('connection_type', STORED_BEFORE);
    if (error || !count) return;
    const { error: deleteError } = await supabase.from('book_connections').delete().eq('user_id', userId).in('connection_type', STORED_BEFORE);
    if (deleteError) console.error('Could not remove the old stored threads:', deleteError);
  } catch (error) {
    console.error('Could not remove the old stored threads:', error);
  }
}

/**
 * Everything the sky page needs: the stars, the reader's own ribbons, the most
 * used tags, and where the stars were last placed (null if never).
 *
 * @returns {Promise<{ nodes: object[], manual: object[], topTags: object[], layout: Record<string, [number, number]> | null }>}
 */
export async function getConstellationGraph(supabase, userId) {
  const [sky, saved] = await Promise.all([loadSky(supabase, userId), fetchSkyLayout(supabase, userId)]);
  // Only the places of books that are still in the library.
  let layout = null;
  if (saved) {
    const ids = new Set(sky.nodes.map((n) => n.id));
    layout = Object.fromEntries(Object.entries(saved).filter(([id]) => ids.has(id)));
  }
  return { ...sky, layout };
}

/** A fetch of tag rows that is simply empty (not an error) when migration 003 has not been run. */
async function quickTagRows(supabase, userId, build) {
  const { data, error } = await build(supabase.from('book_tags').select('book_id, tag').eq('user_id', userId));
  if (error) {
    if (isMissingRelation(error)) return [];
    throw error;
  }
  return data || [];
}

/**
 * The books in the library that share the most with one book, for its page.
 * Weighed like the threads of the sky (a rare tag counts for more than a common one),
 * but found from the tags of this one book, so it costs three small queries however big the library is.
 *
 * @returns {Promise<{ id: string, title: string, shared: string[] }[]>}
 */
export async function fetchNearbyBooks(supabase, userId, bookId, tags, limit = 8) {
  const list = [...new Set(tags)].slice(0, 20);
  if (list.length === 0) return [];

  const [quick, journal, library] = await Promise.all([
    quickTagRows(supabase, userId, (q) => q.in('tag', list).limit(5000)),
    supabase.from('journal_entries').select('book_id, tags').eq('user_id', userId).overlaps('tags', list).limit(3000),
    supabase.from('user_books').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  if (journal.error) throw journal.error;
  if (library.error) throw library.error;

  const byBook = tagsByBook(quick, journal.data || []);
  /** @type {Map<string, number>} */
  const held = new Map();
  for (const own of byBook.values()) for (const tag of own.keys()) held.set(tag, (held.get(tag) ?? 0) + 1);

  const candidates = [...byBook].filter(([id]) => id !== bookId).map(([id, own]) => ({ id, tags: [...own.keys()] }));
  // A few more than asked for: a tagged book may have left the library.
  const best = nearestBooks(list, candidates, held, library.count || candidates.length + 1, limit + 6);
  if (best.length === 0) return [];

  const { data, error } = await supabase
    .from('user_books')
    .select('book_id, book:book_cache(id, title)')
    .eq('user_id', userId)
    .in('book_id', best.map((b) => b.id));
  if (error) throw error;
  const titles = new Map((data || []).filter((row) => row.book).map((row) => [row.book_id, row.book.title]));
  return best.filter((b) => titles.has(b.id)).slice(0, limit).map((b) => ({ id: b.id, title: titles.get(b.id), shared: b.shared }));
}

/**
 * The threads among a handful of books (the stars on the home page): the reader's own ribbons
 * and the ones their tags and genres make.
 *
 * @param {{ id: string, genres?: string[] }[]} books
 */
export async function fetchThreadsAmong(supabase, userId, books) {
  if (books.length < 2) return [];
  const ids = books.map((b) => b.id);
  const [quick, journal, ribbons] = await Promise.all([
    quickTagRows(supabase, userId, (q) => q.in('book_id', ids)),
    supabase.from('journal_entries').select('book_id, tags').eq('user_id', userId).in('book_id', ids),
    supabase
      .from('book_connections')
      .select('from_book_id, to_book_id, label')
      .eq('user_id', userId)
      .eq('connection_type', 'manual')
      .in('from_book_id', ids)
      .in('to_book_id', ids),
  ]);
  if (journal.error) throw journal.error;
  if (ribbons.error) throw ribbons.error;

  const byBook = tagsByBook(quick, journal.data || []);
  const nodes = books.map((b) => ({ id: b.id, genres: b.genres || [], tags: [...(byBook.get(b.id)?.keys() ?? [])] }));
  const manual = (ribbons.data || []).map((c) => ({ source: c.from_book_id, target: c.to_book_id, type: /** @type {const} */ ('manual'), label: c.label, weight: 1 }));
  return allThreads(manual, deriveEdges(nodes, { neighbours: 3 }));
}
