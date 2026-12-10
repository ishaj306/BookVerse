import { cleanCoverUrl } from './covers.js';
import { isMissingRelation } from './db.js';
import { normalizeGenres } from './genres.js';
import { ApiError } from './http.js';
import { searchOpenLibrary, normalizeOpenLibraryDoc } from './open-library.js';
import { MAX_EDITIONS, authorKey, fold, isStrongMatch, isbnFrom, plain, rankBooks, rankGroups, sameTitle, titleKey } from './search-rank.js';
import { likeTerm } from './validate.js';

const GOOGLE_BOOKS_BASE_URL = 'https://www.googleapis.com/books/v1/volumes';

// Google answers at most twenty books to one request, however many are asked for.
const GOOGLE_PAGE = 20;
// A batch of search results asks Google for two of those pages together: about forty books.
const BATCH_PAGES = 2;
// Open Library is asked for this many works per batch.
const OPEN_LIBRARY_PAGE = 24;
// How many results one batch shows, once editions are folded together.
const BATCH_CARDS = 30;
// Past this many results Google's answers are mostly noise, so no more are offered.
const LAST_INDEX = 200;
// How long a catalogue has to answer a search.
const REQUEST_TIMEOUT_MS = 6000;
// The parts of a volume the app keeps. Asking for only these halves what Google sends back.
const VOLUME_FIELDS =
  'totalItems,items(id,volumeInfo(title,subtitle,authors,publisher,publishedDate,description,industryIdentifiers,pageCount,categories,averageRating,ratingsCount,language,imageLinks))';

/** The columns that only exist once migration 005 has been run. */
const EDITION_COLUMNS = ['subtitle', 'publisher', 'language', 'popularity'];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Search Google Books API.
 *
 * Plain words only: the field operators (isbn:, intitle:, inauthor:, subject:)
 * answer with nothing at the moment, while an ISBN or a title and an author typed
 * as plain words find the book.
 *
 * @param {string} query - Search words, or an ISBN
 * @param {number} [maxResults=20] - Books to ask for (Google gives at most 20)
 * @param {number} [startIndex=0] - Pagination offset
 * @returns {Promise<object>} - Parsed Google Books API response
 */
export async function searchGoogleBooks(query, maxResults = GOOGLE_PAGE, startIndex = 0) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY;
  if (!apiKey) {
    throw new Error('GOOGLE_BOOKS_API_KEY is not configured');
  }

  const params = new URLSearchParams({
    q: query,
    maxResults: Math.min(maxResults, 40).toString(),
    startIndex: startIndex.toString(),
    key: apiKey,
    printType: 'books',
    fields: VOLUME_FIELDS,
  });

  // Google now and then answers 503 to a request that works a moment later.
  // A slow answer is as good as none: the search carries on with what the other catalogues say.
  const ask = () => fetch(`${GOOGLE_BOOKS_BASE_URL}?${params}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  let response = await ask();
  if (response.status >= 500) {
    await wait(400);
    response = await ask();
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google Books API error (${response.status}): ${errorText.slice(0, 200)}`);
  }

  return response.json();
}

/**
 * Get a single volume by Google Books volume ID.
 *
 * @param {string} volumeId - Google Books volume ID
 * @returns {Promise<object>} - Parsed volume data
 */
export async function getGoogleBooksVolume(volumeId) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY;
  if (!apiKey) {
    throw new Error('GOOGLE_BOOKS_API_KEY is not configured');
  }

  const response = await fetch(
    `${GOOGLE_BOOKS_BASE_URL}/${encodeURIComponent(volumeId)}?key=${apiKey}`
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google Books API error (${response.status}): ${errorText}`);
  }

  return response.json();
}

/**
 * The book_cache.publication_date column is a Postgres `date`, but Google
 * often returns just "2011" or "2011-05". Pad those, and drop anything else.
 */
export function normalizeDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  if (/^\d{4}$/.test(s)) return `${s}-01-01`;
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

/**
 * Normalize a Google Books volume into our book_cache shape.
 *
 * @param {object} volume - Raw Google Books API volume object
 * @returns {object} - Normalized book data matching the book_cache schema
 */
export function normalizeVolume(volume) {
  const info = volume.volumeInfo || {};

  // Prefer the highest-resolution thumbnail available
  const imageLinks = info.imageLinks || {};
  const coverUrl =
    imageLinks.extraLarge ||
    imageLinks.large ||
    imageLinks.medium ||
    imageLinks.small ||
    imageLinks.thumbnail ||
    imageLinks.smallThumbnail ||
    null;

  // Extract ISBN-13, fall back to ISBN-10
  const identifiers = info.industryIdentifiers || [];
  const isbn13 = identifiers.find((id) => id.type === 'ISBN_13');
  const isbn10 = identifiers.find((id) => id.type === 'ISBN_10');
  const isbn = isbn13?.identifier || isbn10?.identifier || null;

  const votes = Number(info.ratingsCount);
  const language = String(info.language || '').toLowerCase();

  return {
    source_id: volume.id,
    title: info.title || 'Untitled',
    subtitle: info.subtitle || null,
    author: (info.authors || []).join(', ') || null,
    description: info.description || null,
    isbn,
    // https, and without the page curl Google bakes into thumbnails. The
    // browser asks for a larger size itself (see lib/covers.js).
    cover_url: cleanCoverUrl(coverUrl),
    publication_date: normalizeDate(info.publishedDate),
    pages: info.pageCount || null,
    genres: normalizeGenres(info.categories),
    publisher: info.publisher || null,
    // "und" is Google's word for "no idea".
    language: language && language !== 'und' ? language.slice(0, 8) : null,
    popularity: Number.isFinite(votes) && votes > 0 ? Math.round(votes) : null,
  };
}

/** The row without the columns that only exist once migration 005 has been run. */
function withoutEditionColumns(row) {
  const copy = { ...row };
  for (const column of EDITION_COLUMNS) delete copy[column];
  return copy;
}

/**
 * Write normalized books into book_cache and return them with their ids.
 * A book already saved keeps its id. If it was saved before migration 005 and
 * has none of the edition facts, they are filled in from what was just fetched.
 * Without that migration the facts are simply left out.
 */
export async function cacheBooks(normalized, serviceClient) {
  if (normalized.length === 0) return [];

  const sourceIds = normalized.map((b) => b.source_id);

  let hasEditionColumns = true;
  let { data: cached, error: cachedError } = await serviceClient
    .from('book_cache')
    .select('id, source_id, language, publisher')
    .in('source_id', sourceIds);
  if (cachedError && isMissingRelation(cachedError)) {
    hasEditionColumns = false;
    ({ data: cached } = await serviceClient.from('book_cache').select('id, source_id').in('source_id', sourceIds));
  }

  const known = new Map((cached || []).map((c) => [c.source_id, c]));
  const idBySource = new Map((cached || []).map((c) => [c.source_id, c.id]));

  const fresh = normalized.filter((b) => !known.has(b.source_id));
  const unfilled = hasEditionColumns
    ? normalized.filter((b) => {
        const row = known.get(b.source_id);
        return row && !row.language && !row.publisher && (b.language || b.publisher);
      })
    : [];
  const toWrite = [...fresh, ...unfilled];

  if (toWrite.length > 0) {
    const { data: written, error } = await serviceClient
      .from('book_cache')
      .upsert(hasEditionColumns ? toWrite : toWrite.map(withoutEditionColumns), { onConflict: 'source_id' })
      .select('id, source_id');

    if (error) {
      console.error('Error caching books:', error);
    } else {
      for (const row of written || []) idBySource.set(row.source_id, row.id);
    }
  }

  return normalized.map((b) => ({ ...b, id: idBySource.get(b.source_id) || null }));
}

/** Books already saved that match a search, best first. */
async function searchCache(query, serviceClient, limit) {
  const term = likeTerm(query);
  if (term.length < 2) return [];

  const { data, error } = await serviceClient.rpc('search_books', { q: term, lim: limit });
  if (!error) return data || [];
  if (!isMissingRelation(error)) console.error('Search of saved books failed:', error.message);

  // Migration 005 has not been run (or the lookup failed): the plain lookup, in no particular order.
  const { data: rows, error: fallbackError } = await serviceClient
    .from('book_cache')
    .select('*')
    .or(`title.ilike.%${term}%,author.ilike.%${term}%`)
    .limit(limit);
  return fallbackError ? [] : rows || [];
}

/** Saved books with this ISBN. */
async function searchCacheByIsbn(isbn, serviceClient) {
  const { data, error } = await serviceClient.from('book_cache').select('*').eq('isbn', isbn).limit(5);
  return error ? [] : data || [];
}

const sameIsbn = (book, isbn) => String(book.isbn || '').replace(/-/g, '').toLowerCase() === isbn;

/**
 * Does what is saved already answer the search, so Google need not be asked?
 * An ISBN found, or a dozen books that plainly answer a title, one of them that title.
 */
function savedIsEnough(saved, query, isbn) {
  if (isbn) return saved.some((book) => sameIsbn(book, isbn));
  const strong = saved.filter((book) => isStrongMatch(book, query));
  return strong.length >= 12 && strong.some((book) => titleKey(book.title) === titleKey(query));
}

/**
 * Search for books: what is already saved, Google Books and Open Library together
 * (Google for fresh details and covers, Open Library for the well-known books and
 * how popular they are). The books come back ranked, with every edition of one book
 * folded into one result. Only the books that are shown are saved for next time.
 *
 * A search is answered in batches. The first has no `after`; a batch that has more
 * says which one comes next (`next`), and that number goes back as `after`. A
 * search that saved books answered in full says `next: 0`, since the other
 * catalogues have not been asked yet.
 *
 * @param {string} query - Search words, or an ISBN
 * @param {import('@supabase/supabase-js').SupabaseClient} serviceClient - Service role Supabase client
 * @param {object} [options]
 * @param {number | null} [options.after=null] the batch to fetch; null for the first, which also looks at what is saved
 * @param {string | null} [options.lang=null] the reader's language ("en"), which ranks books in it first
 * @param {{ google?: typeof searchGoogleBooks, openLibrary?: typeof searchOpenLibrary }} [options.sources] stand-ins for the catalogues, for tests
 * @returns {Promise<{books: object[], next: number | null, totalItems: number, source: string, degraded: boolean}>}
 */
export async function searchBooksWithCache(query, serviceClient, options = {}) {
  const { after = null, lang = null, sources = {} } = options;
  const google = sources.google ?? searchGoogleBooks;
  const openLibrary = sources.openLibrary ?? searchOpenLibrary;
  const first = after === null;
  const batch = after ?? 0;
  const isbn = isbnFrom(query);

  // 1. What is already saved. Only for the first batch: later ones go beyond what is saved.
  let saved = [];
  if (first) saved = isbn ? await searchCacheByIsbn(isbn, serviceClient) : await searchCache(query, serviceClient, 40);
  if (first && savedIsEnough(saved, query, isbn)) {
    const books = rankBooks(saved, query, { lang }).slice(0, BATCH_CARDS);
    return { books, next: 0, totalItems: saved.length, source: 'cache', degraded: false };
  }

  // 2. The catalogues, all at once: Google in two requests, so a batch is about forty books, and Open Library in one.
  const googlePages = isbn ? 1 : BATCH_PAGES;
  const googleStart = batch * GOOGLE_PAGE * BATCH_PAGES;
  const settled = await Promise.allSettled([
    ...Array.from({ length: googlePages }, (_, i) => google(isbn || query, GOOGLE_PAGE, googleStart + i * GOOGLE_PAGE)),
    openLibrary(isbn ? `isbn:${isbn}` : query, OPEN_LIBRARY_PAGE, batch * OPEN_LIBRARY_PAGE),
  ]);
  settled.forEach((result, i) => {
    if (result.status === 'rejected') console.error(`${i < googlePages ? 'Google Books' : 'Open Library'} search failed:`, result.reason?.message);
  });
  const googleAnswers = settled.slice(0, googlePages).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const olAnswer = settled[googlePages].status === 'fulfilled' ? settled[googlePages].value : null;
  const googleItems = googleAnswers.flatMap((answer) => answer.items || []);
  const olDocs = olAnswer?.docs || [];
  const failed = settled.some((r) => r.status === 'rejected');
  const outsideAnswered = googleAnswers.length > 0 || olAnswer !== null;

  // There may be more if either catalogue filled its page, and the results have not gone stale.
  const full = (googleAnswers[0]?.items?.length ?? 0) >= GOOGLE_PAGE || olDocs.length >= OPEN_LIBRARY_PAGE;
  const next = !isbn && full && (batch + 1) * GOOGLE_PAGE * BATCH_PAGES < LAST_INDEX ? batch + 1 : null;

  // 3. Rank everything together, keep the first screenful, and save only those books.
  const savedSources = new Set(saved.map((b) => b.source_id));
  const outside = [...googleItems.map(normalizeVolume), ...olDocs.map(normalizeOpenLibraryDoc)];
  const fresh = outside.filter((b) => !savedSources.has(b.source_id));
  // An ISBN names one book; the rest of what came back is only a few lookalikes.
  const shown = rankGroups([...saved, ...fresh], query, { lang }).slice(0, isbn ? 3 : BATCH_CARDS);

  const members = shown.flatMap(({ primary, others }) => [primary, ...others.slice(0, MAX_EDITIONS)]);
  // A book saved before migration 005 has none of the edition facts; if a catalogue just gave them, they are filled in.
  const outsideBySource = new Map(outside.map((b) => [b.source_id, b]));
  const refresh = members.filter((b) => b.id && !b.language && !b.publisher).map((b) => outsideBySource.get(b.source_id)).filter(Boolean);
  const unsaved = members.filter((b) => !b.id);
  const idBySource = new Map((await cacheBooks([...unsaved, ...refresh], serviceClient)).map((b) => [b.source_id, b.id]));
  const withId = (b) => (b.id ? b : { ...b, id: idBySource.get(b.source_id) || null });
  const books = shown.flatMap(({ primary, others }) => {
    // A book that could not be saved cannot be opened or shelved, so it is left out (another copy of it may stand in).
    const copies = [primary, ...others.slice(0, MAX_EDITIONS)].map(withId).filter((b) => b.id);
    return copies.length ? [fold({ primary: copies[0], others: copies.slice(1) })] : [];
  });

  if (books.length === 0 && failed && !outsideAnswered) throw new ApiError(502, 'The book catalogues are not answering right now. Try again in a moment.');
  const totalItems = Math.max(0, saved.length, ...googleAnswers.map((a) => a.totalItems || 0), olAnswer?.numFound || 0);
  return { books, next, totalItems, source: !outsideAnswered ? 'cache' : olAnswer && !googleAnswers.length ? 'openlibrary' : 'google', degraded: failed && books.length > 0 };
}

/** "Dune (Dune Chronicles, #1)" -> "Dune": the series in brackets is not part of the title that is saved. */
function withoutSeries(title) {
  return String(title).replace(/\s*\([^)]*\)\s*$/, '').trim() || String(title);
}

/**
 * Is this exact title, by this author, already in the shared cache? Anyone's
 * earlier search or import may have put it there, and finding it here costs no
 * request to Google (whose daily allowance is small and shared by everyone).
 */
async function findCachedByTitle(title, author, serviceClient) {
  if (!author) return null; // the same title by different authors is common ("Beloved"): do not guess
  const bare = withoutSeries(title);
  // ilike with no wildcards is a case-insensitive equality, as long as %, _ and \ in the title are escaped.
  const exact = bare.replace(/[\\%_]/g, '\\$&');
  const { data } = await serviceClient.from('book_cache').select('*').ilike('title', exact).limit(5);
  const surname = authorKey(author);
  return (data || []).find((row) => plain(row.author).split(' ').includes(surname)) || null;
}

/** The book that is plainly the one asked for, out of what a search found, or null. */
function pickMatch(found, { title, author, isbn }) {
  const matches = found.filter((book) => {
    if (isbn && sameIsbn(book, isbn)) return true;
    if (!sameTitle(title, book.title)) return false;
    // With an author given, it has to be one of the book's authors.
    return !author || plain(book.author).split(' ').includes(authorKey(author));
  });
  return rankBooks(matches, title)[0] || null;
}

/**
 * Find the best cached/remote match for an imported row (ISBN first, then
 * title + author) and make sure it is in book_cache. Returns the cached book
 * or null.
 */
export async function findOrCacheBook({ title, author, isbn }, serviceClient) {
  const wanted = { title, author, isbn: isbnFrom(isbn || '') };
  // The series in brackets is not part of what a catalogue calls the book.
  const bare = withoutSeries(title);

  if (wanted.isbn) {
    const { data } = await serviceClient.from('book_cache').select('*').eq('isbn', isbn).limit(1);
    if (data && data.length > 0) return data[0];
  }

  const cached = await findCachedByTitle(title, author, serviceClient);
  if (cached) return cached;

  // Plain words: an ISBN, or a title and an author. (Google's field operators find nothing.)
  const queries = [];
  if (wanted.isbn) queries.push(wanted.isbn);
  if (title) queries.push(`${bare} ${author || ''}`.trim());

  for (const q of queries) {
    try {
      const res = await searchGoogleBooks(q, 10, 0);
      const match = pickMatch((res.items || []).map(normalizeVolume), wanted);
      if (match) {
        const [book] = await cacheBooks([match], serviceClient);
        if (book?.id) return book;
      }
    } catch (error) {
      console.error('Book lookup failed:', error.message);
    }
  }

  try {
    const ol = await searchOpenLibrary(`${bare}${author ? ` ${author}` : ''}`, 5, 0);
    const match = pickMatch((ol.docs || []).map(normalizeOpenLibraryDoc), wanted);
    if (match) {
      const [book] = await cacheBooks([match], serviceClient);
      if (book?.id) return book;
    }
  } catch (error) {
    console.error('Open Library lookup failed:', error.message);
  }

  return null;
}
