// @ts-check
/**
 * Putting book search results in a sensible order. Pure functions with nothing
 * to fetch, so they are easy to test and serve both places a list of results is
 * put together: the search route on the server (what the saved books, Google
 * Books and Open Library found, ranked, with the editions of one book folded into
 * one) and the Discover page in the browser (a later batch added under the first).
 */

/**
 * What the search needs to know about a book. A `book_cache` row and a freshly
 * normalised Google Books or Open Library result both fit.
 * @typedef {object} Candidate
 * @property {string} [id]
 * @property {string} [source_id]
 * @property {string} title
 * @property {string | null} [author]
 * @property {string | null} [isbn]
 * @property {string | null} [cover_url]
 * @property {number | null} [pages]
 * @property {string | null} [description]
 * @property {string | null} [publisher]
 * @property {string | null} [language]
 * @property {string | null} [publication_date]
 * @property {number | null} [popularity] how many readers the catalogue knows of (ratings, shelves)
 */

/**
 * Another edition of a book that is shown once, with just what tells editions apart.
 * @typedef {object} Edition
 * @property {string | undefined} id
 * @property {string | null} publisher
 * @property {string | null} publication_date
 * @property {number | null} pages
 * @property {string | null} language
 * @property {string | null} cover_url
 */

/** @typedef {{ edition_count: number, editions: Edition[] }} Folded */

/**
 * One book as it will be shown, with the other copies of it that were found.
 * @template T
 * @typedef {{ primary: T, others: T[] }} Group
 */

/** How many other editions a result keeps the facts of. */
export const MAX_EDITIONS = 6;

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'phd', 'md']);
// Words that say nothing about which book is meant.
const STOP_WORDS = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'by', 'with', 'at', 'is']);

// Summaries, study guides and the like crowd real books out of a title search. They are
// pushed down, never hidden, and not at all when the search itself asks for one.
const GUIDE_TITLE = /\b(summary of|summary and analysis|a summary|book summary|chapter summary|study guide|sparknotes|cliffsnotes|cliffs notes|workbook|trivia|lesson plans?|teachers? guide|analysis of|conversation starters|reading guide|book notes)\b/;
const GUIDE_AUTHOR = /\b(instaread|bookrags|gradesaver|supersummary|sparknotes|cliffsnotes|readtrepreneur|worth books|zip reads|quickread|milkyway media|goldmine reads|everest media|abbey beaufort|dreamreads|bright summaries|swift reads|book habits|bookhabits|fastread)\b/;

/**
 * Lowercase, no accents or punctuation, single spaces: "Brontë, Charlotte" -> "bronte charlotte".
 * Letters and digits of every script are kept.
 *
 * @param {unknown} text
 */
export function plain(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * The part of a title that says which book it is: no series or format in brackets,
 * no ": A Novel" or ": Deluxe Edition", no leading "The". "Dune (Dune Chronicles, #1)"
 * and "Dune: Deluxe Edition" both come out as "dune".
 *
 * @param {unknown} title
 */
export function titleKey(title) {
  const trimmed = String(title ?? '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s*[:\-–—]\s*(?:an?\s+|the\s+)?(?:novel|memoir|story|stories|thriller|mystery|romance|play|poems|tale|love story|true story)\s*$/i, '')
    .replace(/\s*[:\-–—,]\s*[^:\-–—,]*\bedition\s*$/i, '');
  return plain(trimmed).replace(/^(?:the|a|an)\s+/, '');
}

/**
 * Is `found` the book that `wanted` names? The titles agree once series and format are
 * set aside, or one of them has a subtitle the other lacks ("The Hobbit, or There and
 * Back Again" is "The Hobbit"). Two different subtitles are two different books, and so
 * are "Dune" and "Dune Messiah". Used when a book from outside (an imported row) is
 * looked up and a wrong match is worse than none.
 *
 * @param {unknown} wanted
 * @param {unknown} found
 */
export function sameTitle(wanted, found) {
  const a = titleKey(wanted);
  const b = titleKey(found);
  if (!a || !b) return false;
  if (a === b) return true;
  const mainOf = (/** @type {unknown} */ title) => titleKey(String(title ?? '').split(/\s*[:–—]\s*|\s+-\s+|,\s+or\s+/i)[0]);
  const [mainA, mainB] = [mainOf(wanted), mainOf(found)];
  return mainA === mainB && (mainA === a || mainB === b);
}

/**
 * The surname of the first author ("Daphne du Maurier, Someone Else" -> "maurier").
 *
 * @param {unknown} author
 */
export function authorKey(author) {
  const first = String(author ?? '').split(/[,;]/)[0];
  const words = plain(first).split(' ').filter((w) => w && !NAME_SUFFIXES.has(w));
  return words.length ? words[words.length - 1] : '';
}

/**
 * Two editions of one book share this key. Books with no usable title never match each other.
 *
 * @param {Candidate} book
 * @param {number | string} [fallback] makes the key unique when there is no title to go by
 */
export function workKey(book, fallback = '') {
  const title = titleKey(book.title);
  return title ? `${title}|${authorKey(book.author)}` : `untitled:${book.id ?? fallback}`;
}

/**
 * Can `a` be turned into `b` with at most `max` edits (a letter changed, dropped,
 * added, or two neighbours swapped)?
 *
 * @param {string} a
 * @param {string} b
 * @param {number} max
 */
export function withinEdits(a, b, max) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > max) return false;
  /** @type {number[][]} */
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length] <= max;
}

/**
 * Is the search word one of these words, or the start of one, or one slip of the
 * fingers away from one ("frankenstien")?
 *
 * @param {string[]} words
 * @param {string} token
 */
function hasWord(words, token) {
  const slips = token.length >= 9 ? 2 : token.length >= 5 ? 1 : 0;
  return words.some((w) => w === token || (token.length >= 3 && w.startsWith(token)) || (slips > 0 && withinEdits(w, token, slips)));
}

/**
 * The words of a search that say something. If every word is a small one ("the
 * who"), they all count.
 *
 * @param {string} query
 */
function meaningfulWords(query) {
  const words = plain(query).split(' ').filter(Boolean);
  const kept = words.filter((w) => !STOP_WORDS.has(w));
  return kept.length ? kept : words;
}

/** Does a whole search term, once written out, name this book's ISBN? */
function isbnMatches(/** @type {Candidate} */ book, /** @type {string} */ digits) {
  if (!book.isbn || !/^(?:\d{9}[\dx]|\d{13})$/.test(digits)) return false;
  return String(book.isbn).replace(/-/g, '').toLowerCase() === digits;
}

/**
 * How much of the search is in the book: its words in the title and the author, a
 * whole-title match, an ISBN typed whole. 0 means nothing of it is there at all.
 *
 * @param {Candidate} book
 * @param {string} query
 */
export function relevance(book, query) {
  const q = plain(query);
  const tokens = meaningfulWords(query);
  const title = plain(book.title);
  const author = plain(book.author);
  const titleWords = title ? title.split(' ') : [];
  const authorWords = author ? author.split(' ') : [];
  let score = 0;

  if (tokens.length) {
    let inTitle = 0;
    let inAuthor = 0;
    let inEither = 0;
    for (const token of tokens) {
      const t = hasWord(titleWords, token);
      const a = hasWord(authorWords, token);
      if (t) inTitle++;
      if (a) inAuthor++;
      if (t || a) inEither++;
    }
    const n = tokens.length;
    score += 4 * (inTitle / n) + 4 * (inAuthor / n) + 3 * (inEither / n);
    if (title === q || titleKey(book.title) === titleKey(query)) score += 8;
    else if (title.startsWith(`${q} `)) score += 4;

    // A title the search names in full ("Dune" for "dune frank herbert") beats one with extra words ("Dune Saga Collection").
    const keyWords = titleKey(book.title).split(' ').filter(Boolean);
    const named = keyWords.filter((w) => tokens.includes(w)).length;
    if (keyWords.length && named) score += 8 * (named / keyWords.length);
  }

  if (isbnMatches(book, q.replace(/ /g, ''))) score += 30;
  return score;
}

/**
 * How well a book answers a search. Only the order matters, not the numbers:
 * what is in the book comes first (see `relevance`), then a cover, a page count and
 * how well known it is as tie-breakers. A study guide sinks, and a book in another
 * language than the reader's sinks a little.
 *
 * @param {Candidate} book
 * @param {string} query
 * @param {{ lang?: string | null }} [options] `lang` is the reader's two-letter language
 */
export function scoreBook(book, query, { lang } = {}) {
  const q = plain(query);
  const title = plain(book.title);
  const author = plain(book.author);
  let score = relevance(book, query);

  if (book.cover_url) score += 1.5;
  if (book.pages) score += 0.4;
  if (book.description) score += 0.3;
  const known = Number(book.popularity) || 0;
  if (known > 0) score += Math.min(3, Math.log10(1 + known) * 0.9);

  if (lang && book.language && String(book.language).slice(0, 2).toLowerCase() !== lang) score -= 2.5;

  const wantsGuides = GUIDE_TITLE.test(q) || GUIDE_AUTHOR.test(q);
  if (!wantsGuides && (GUIDE_TITLE.test(title) || GUIDE_AUTHOR.test(author))) score -= 10;

  return score;
}

/**
 * Does the book plainly answer the search: every word of it is in the title or the
 * author. Used to tell whether what is already saved is enough without asking outside.
 *
 * @param {Candidate} book
 * @param {string} query
 */
export function isStrongMatch(book, query) {
  const tokens = meaningfulWords(query);
  if (!tokens.length) return false;
  const titleWords = plain(book.title).split(' ');
  const authorWords = plain(book.author).split(' ');
  return tokens.every((token) => hasWord(titleWords, token) || hasWord(authorWords, token));
}

/**
 * How much of a book's own page the catalogue can fill in. The copy of a book
 * that opens when it is picked should be the most complete one.
 *
 * @param {Candidate} book
 * @param {string | null | undefined} lang
 */
function completeness(book, lang) {
  let value = 0;
  if (book.cover_url) value += 3;
  if (book.description) value += 2;
  if (book.pages) value += 1;
  if (book.publisher) value += 0.5;
  if (book.isbn) value += 0.5;
  if (lang && book.language && String(book.language).slice(0, 2).toLowerCase() === lang) value += 2;
  return value;
}

/**
 * @param {Candidate} book
 * @returns {Edition}
 */
function toEdition(book) {
  return {
    id: book.id,
    publisher: book.publisher ?? null,
    publication_date: book.publication_date ?? null,
    pages: book.pages ?? null,
    language: book.language ?? null,
    cover_url: book.cover_url ?? null,
  };
}

/**
 * Order books by how well they answer the search and gather the copies of one
 * book (its editions, or the same book from two catalogues) into a group. A group
 * stands where its best-scoring copy would, and the copy shown is the most complete.
 *
 * @template {Candidate} T
 * @param {T[]} books
 * @param {string} query
 * @param {{ lang?: string | null }} [options]
 * @returns {Group<T>[]}
 */
export function rankGroups(books, query, options = {}) {
  const digits = plain(query).replace(/ /g, '');
  const scored = books.map((book, index) => ({
    book,
    index,
    score: scoreBook(book, query, options),
    onTopic: relevance(book, query) > 0,
    isbn: isbnMatches(book, digits),
  }));
  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  // An ISBN typed whole names one book: what else came back is beside the point.
  // Otherwise a book that has none of the words only got here by sounding alike (a
  // misspelling, a lookalike word). Once a few books really have the words, those are
  // the answer; with fewer, the lookalikes may be all there is.
  const exact = scored.filter((s) => s.isbn);
  const onTopic = scored.filter((s) => s.onTopic);
  const kept = exact.length ? exact : onTopic.length >= 3 ? onTopic : scored;

  /** @type {Map<string, typeof scored>} */
  const groups = new Map();
  for (const entry of kept) {
    const key = workKey(entry.book, entry.index);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }

  // `kept` is best-first, so the groups come out in the order of their best member.
  return [...groups.values()].map((members) => {
    const shown = members.reduce((best, m) => (completeness(m.book, options.lang) > completeness(best.book, options.lang) ? m : best));
    const popularity = Math.max(...members.map((m) => Number(m.book.popularity) || 0));
    return {
      primary: popularity && !shown.book.popularity ? { ...shown.book, popularity } : shown.book,
      others: members.filter((m) => m !== shown).map((m) => m.book),
    };
  });
}

/**
 * A group as one result: the copy shown, how many copies there are, and what tells the others apart.
 *
 * @template {Candidate} T
 * @param {Group<T>} group
 * @returns {T & Folded}
 */
export function fold({ primary, others }) {
  return { ...primary, edition_count: others.length + 1, editions: others.slice(0, MAX_EDITIONS).map(toEdition) };
}

/**
 * The search results as the page shows them: ranked, with the editions of one book folded into one.
 *
 * @template {Candidate} T
 * @param {T[]} books
 * @param {string} query
 * @param {{ lang?: string | null }} [options]
 * @returns {(T & Folded)[]}
 */
export function rankBooks(books, query, options = {}) {
  return rankGroups(books, query, options).map(fold);
}

/**
 * Add a later batch of results under the ones already shown. A book shown before is
 * left out, and another edition of a book that is already shown is counted on that
 * book's card rather than getting a card of its own.
 *
 * @template {Candidate & Folded} T
 * @param {T[]} shown
 * @param {T[]} batch
 * @returns {T[]}
 */
export function addBatch(shown, batch) {
  const out = [...shown];
  const seen = new Set();
  /** @type {Map<string, number>} */
  const byWork = new Map();
  out.forEach((book, i) => {
    if (book.id) seen.add(book.id);
    for (const edition of book.editions) if (edition.id) seen.add(edition.id);
    byWork.set(workKey(book, i), i);
  });

  for (const book of batch) {
    const key = workKey(book, out.length);
    const at = byWork.get(key);
    if (at === undefined) {
      if (book.id && seen.has(book.id)) continue;
      byWork.set(key, out.length);
      out.push(book);
    } else {
      // The book is on show already; anything about it that has not been seen goes on its card.
      const fresh = [toEdition(book), ...book.editions].filter((edition) => edition.id && !seen.has(edition.id));
      if (fresh.length) out[at] = { ...out[at], edition_count: out[at].edition_count + fresh.length, editions: [...out[at].editions, ...fresh] };
    }
    if (book.id) seen.add(book.id);
    for (const edition of book.editions) if (edition.id) seen.add(edition.id);
  }
  return out;
}

/**
 * The reader's language from an Accept-Language header ("en-GB,en;q=0.9" -> "en"), or null.
 *
 * @param {string | null | undefined} header
 */
export function preferredLanguage(header) {
  const first = String(header ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  const code = first.split(/[-;]/)[0];
  return /^[a-z]{2,3}$/.test(code) ? code.slice(0, 2) : null;
}

/**
 * A bare ISBN typed into the search (hyphens and spaces allowed), or null.
 *
 * @param {string} query
 */
export function isbnFrom(query) {
  const digits = String(query).replace(/[\s-]/g, '').toLowerCase();
  return /^(?:\d{9}[\dx]|\d{13})$/.test(digits) ? digits : null;
}
