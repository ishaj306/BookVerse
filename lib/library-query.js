// @ts-check
/**
 * What the Library page can ask for (a status, a shelf, some words, an order, a
 * page) and how the server turns that into queries. The page and the route
 * share the list of orders below.
 */

import { isMissingRelation } from './db.js';
import { ApiError } from './http.js';
import { plain } from './search-rank.js';
import { BOOK_STATUSES, isUuid, likeTerm, optionalInt, requireStatus } from './validate.js';

/**
 * The orders a library can be put in. `column` is a column of `user_books`, or
 * `book(...)` for one of the book itself.
 */
export const LIBRARY_SORTS = [
  { id: 'recent', label: 'Recently updated', column: 'updated_at', ascending: false, nullsFirst: undefined },
  { id: 'added', label: 'Date added', column: 'created_at', ascending: false, nullsFirst: undefined },
  { id: 'finished', label: 'Date finished', column: 'finished_at', ascending: false, nullsFirst: false },
  { id: 'rating', label: 'Rating', column: 'rating', ascending: false, nullsFirst: false },
  { id: 'title', label: 'Title A–Z', column: 'book(title)', ascending: true, nullsFirst: undefined },
  { id: 'author', label: 'Author A–Z', column: 'book(author)', ascending: true, nullsFirst: false },
  { id: 'pages', label: 'Longest first', column: 'book(pages)', ascending: false, nullsFirst: false },
];

/** How many books the Library page asks for at a time. */
export const LIBRARY_PAGE = 60;

const LIST_COLUMNS = 'id, book_id, status, rating, progress, started_at, finished_at, created_at, updated_at';
const BOOK_COLUMNS = 'id, title, author, cover_url, pages, genres, publication_date';

/**
 * @typedef {object} LibraryParams
 * @property {string | null} status
 * @property {string | null} bookId
 * @property {string | null} shelf
 * @property {string[]} words every one of these must be in the title or the author
 * @property {string[]} plainWords the same words in capitals-and-accents-free form, for the saved plain text
 * @property {string} sort an `id` from LIBRARY_SORTS
 * @property {number} limit
 * @property {number} offset
 */

/**
 * Read and check the query string of GET /api/library.
 *
 * @param {URLSearchParams} searchParams
 * @returns {LibraryParams}
 */
export function parseLibraryParams(searchParams) {
  const status = searchParams.get('status');
  const bookId = searchParams.get('book_id');
  const shelf = searchParams.get('shelf');
  const sort = searchParams.get('sort') || 'recent';
  const search = searchParams.get('q') || '';

  if (!LIBRARY_SORTS.some((s) => s.id === sort)) throw new ApiError(400, `sort must be one of: ${LIBRARY_SORTS.map((s) => s.id).join(', ')}`);
  if (bookId && !isUuid(bookId)) throw new ApiError(400, 'book_id must be a valid id');
  if (shelf && !isUuid(shelf)) throw new ApiError(400, 'shelf must be a valid id');
  if (search.length > 100) throw new ApiError(400, 'The search is too long');

  const words = likeTerm(search).split(' ').filter(Boolean).slice(0, 6);
  return {
    status: status ? requireStatus(status) : null,
    bookId: bookId || null,
    shelf: shelf || null,
    words,
    plainWords: plain(words.join(' ')).split(' ').filter(Boolean),
    sort,
    limit: optionalInt(searchParams.get('limit') ?? 200, 'limit', { min: 1, max: 500 }) ?? 200,
    offset: optionalInt(searchParams.get('offset') ?? 0, 'offset', { min: 0 }) ?? 0,
  };
}

/** Does the query look inside the books themselves (a search word or a shelf)? */
const looksInside = (/** @type {LibraryParams} */ params) => params.words.length > 0 || Boolean(params.shelf);

/**
 * The book joined to each row. It is an inner join: every library row has a book,
 * and an inner join is what lets the query filter and sort the rows by it.
 */
function bookEmbed(/** @type {LibraryParams} */ params, /** @type {string} */ columns) {
  return `book:book_cache!inner(${columns}${params.shelf ? ', shelf_books!inner(shelf_id)' : ''})`;
}

/**
 * @typedef {object} QueryOptions
 * @property {boolean} [searchText] search the saved plain text ("bronte" finds "Brontë"), which
 *           exists once migration 005 has been run; otherwise the title and author are matched as written
 */

/**
 * @param {any} supabase
 * @param {string} userId
 * @param {LibraryParams} params
 * @param {string} columns
 * @param {{ count?: 'exact', head?: boolean }} selectOptions
 * @param {QueryOptions} options
 */
function filtered(supabase, userId, params, columns, selectOptions, { searchText = true } = {}) {
  let query = supabase.from('user_books').select(columns, selectOptions).eq('user_id', userId);
  if (params.status) query = query.eq('status', params.status);
  if (params.bookId) query = query.eq('book_id', params.bookId);
  if (params.shelf) query = query.eq('book.shelf_books.shelf_id', params.shelf);
  // Each word has to be somewhere in the title or the author; several words narrow it down.
  if (searchText) {
    for (const word of params.plainWords) query = query.ilike('book.search_text', `%${word}%`);
  } else {
    for (const word of params.words) query = query.or(`title.ilike.%${word}%,author.ilike.%${word}%`, { referencedTable: 'book' });
  }
  return query;
}

/**
 * One page of the library, in the order asked for. `id` is the last sort key, so
 * rows with the same value (every book of one import shares a timestamp) keep a
 * fixed order and no book is repeated or missed between pages.
 *
 * @param {any} supabase
 * @param {string} userId
 * @param {LibraryParams} params
 * @param {QueryOptions} [options]
 */
export function libraryPageQuery(supabase, userId, params, options = {}) {
  const sort = LIBRARY_SORTS.find((s) => s.id === params.sort) ?? LIBRARY_SORTS[0];
  return filtered(supabase, userId, params, `${LIST_COLUMNS}, ${bookEmbed(params, BOOK_COLUMNS)}`, { count: 'exact' }, options)
    .order(sort.column, { ascending: sort.ascending, nullsFirst: sort.nullsFirst })
    .order('id')
    .range(params.offset, params.offset + params.limit - 1);
}

/**
 * How many books are in each status, under the same shelf and search (the status
 * of the page itself is ignored). Five small count-only queries.
 *
 * @param {any} supabase
 * @param {string} userId
 * @param {LibraryParams} params
 * @param {QueryOptions} [options]
 * @returns {Promise<Record<string, number>>}
 */
export async function libraryCounts(supabase, userId, params, options = {}) {
  const columns = looksInside(params) ? `id, ${bookEmbed(params, 'id')}` : 'id';
  const results = await Promise.all(
    BOOK_STATUSES.map((status) => filtered(supabase, userId, { ...params, status }, columns, { count: 'exact', head: true }, options))
  );
  /** @type {Record<string, number>} */
  const counts = { all: 0 };
  results.forEach((result, i) => {
    if (result.error) throw result.error;
    counts[BOOK_STATUSES[i]] = result.count || 0;
    counts.all += result.count || 0;
  });
  return counts;
}

// When the database has no plain text to search yet (migration 005 not run), say so for a while
// instead of failing a request and trying again on every search.
let plainTextMissingUntil = 0;

/** Forget that the plain text was missing (for tests). */
export function forgetMissingPlainText() {
  plainTextMissingUntil = 0;
}

/**
 * A page of the library, and with `withCounts` its counts by status. A search goes through the saved
 * plain text; if the database has none (no migration 005), it falls back to matching the
 * title and author as written, which only differs for accents and capitals.
 *
 * @param {any} supabase
 * @param {string} userId
 * @param {LibraryParams} params
 * @param {boolean} [withCounts]
 * @returns {Promise<{ list: { data: any[] | null, count: number | null }, counts: Record<string, number> | null }>}
 */
export async function loadLibrary(supabase, userId, params, withCounts = false) {
  /** @param {boolean} searchText */
  const run = async (searchText) => {
    const [page, counted] = await Promise.allSettled([
      libraryPageQuery(supabase, userId, params, { searchText }),
      withCounts ? libraryCounts(supabase, userId, params, { searchText }) : null,
    ]);
    // The page's own answer says what went wrong: a count-only request gets no body back, so its error has no code.
    if (page.status === 'rejected') throw page.reason;
    if (page.value.error) throw page.value.error;
    if (counted.status === 'rejected') throw counted.reason;
    return { list: page.value, counts: counted.value };
  };

  if (params.plainWords.length > 0 && Date.now() >= plainTextMissingUntil) {
    try {
      return await run(true);
    } catch (error) {
      if (!isMissingRelation(/** @type {any} */ (error))) throw error;
      plainTextMissingUntil = Date.now() + 60_000;
    }
  }
  return run(false);
}

/**
 * The rows as the page wants them: the shelf link that was only joined in to filter by is dropped.
 *
 * @param {any[] | null} rows
 */
export function tidyRows(rows) {
  return (rows || []).map((row) => {
    if (!row.book || !('shelf_books' in row.book)) return row;
    const { shelf_books: _link, ...book } = row.book;
    return { ...row, book };
  });
}
