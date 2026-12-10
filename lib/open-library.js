import { normalizeGenres } from './genres.js';

const OPEN_LIBRARY_SEARCH_URL = 'https://openlibrary.org/search.json';

// Open Library names languages with three letters; the rest of the app uses two.
const LANGUAGES = { eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', ger: 'de', deu: 'de', ita: 'it', por: 'pt', rus: 'ru', jpn: 'ja', chi: 'zh', zho: 'zh', ara: 'ar', hin: 'hi', dut: 'nl', nld: 'nl', swe: 'sv', pol: 'pl', tur: 'tr', kor: 'ko', lat: 'la', gre: 'el', ell: 'el' };

/**
 * Search Open Library: a second source beside Google Books for a search, and the
 * place to ask for books in a subject ("subject:gothic AND subject:romance").
 *
 * @param {string} query
 * @param {number} [limit]
 * @param {number} [offset]
 * @param {{ sort?: string }} [options] `sort`: "rating" puts the best-loved books first
 */
export async function searchOpenLibrary(query, limit = 20, offset = 0, { sort } = {}) {
  const params = new URLSearchParams({
    q: query,
    limit: String(Math.min(limit, 40)),
    offset: String(offset),
    fields: 'key,title,author_name,first_publish_year,cover_i,isbn,number_of_pages_median,subject,publisher,language,ratings_count,readinglog_count',
  });
  if (sort) params.set('sort', sort);

  const response = await fetch(`${OPEN_LIBRARY_SEARCH_URL}?${params}`, {
    headers: { 'User-Agent': 'BookVerse/0.1 (reading archive)' },
    signal: AbortSignal.timeout(6000),
  });

  if (!response.ok) {
    throw new Error(`Open Library error (${response.status})`);
  }
  return response.json();
}

/** Normalize an Open Library search doc into the book_cache shape. */
export function normalizeOpenLibraryDoc(doc) {
  // A work lists every language it was ever published in; only a single one says anything about this book.
  const languages = [...new Set((doc.language || []).map((code) => LANGUAGES[code] || null).filter(Boolean))];
  // How many readers have rated it or put it on a shelf: what puts "Dune" above a thesis about dunes.
  const known = (Number(doc.readinglog_count) || 0) + (Number(doc.ratings_count) || 0);
  return {
    source_id: `ol:${doc.key}`,
    title: doc.title || 'Untitled',
    subtitle: null,
    author: (doc.author_name || []).join(', ') || null,
    description: null,
    isbn: (doc.isbn || []).find((i) => i.length === 13) || (doc.isbn || [])[0] || null,
    cover_url: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null,
    publication_date: doc.first_publish_year ? `${doc.first_publish_year}-01-01` : null,
    pages: doc.number_of_pages_median || null,
    genres: normalizeGenres((doc.subject || []).slice(0, 6)),
    publisher: (doc.publisher || [])[0] || null,
    language: languages.length === 1 ? languages[0] : null,
    popularity: known > 0 ? known : null,
  };
}
