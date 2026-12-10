import test from 'node:test';
import assert from 'node:assert/strict';
import { findOrCacheBook, normalizeVolume, searchBooksWithCache } from '../lib/google-books.js';
import { normalizeOpenLibraryDoc } from '../lib/open-library.js';

const quiet = (fn) => async (...args) => {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn(...args);
  } finally {
    console.error = original;
  }
};

/** An in-memory stand-in for the book_cache table as the service client sees it. */
function makeClient({ rows = [], migrated = true, rpc = 'ranked', failWrites = false } = {}) {
  const table = new Map(rows.map((r, i) => [r.source_id, { id: r.id || `saved${i}`, ...r }]));
  const log = { upserts: [], rpcCalls: 0, selects: [] };
  let counter = 0;
  const EDITION = ['subtitle', 'publisher', 'language', 'popularity'];

  const from = (name) => {
    assert.equal(name, 'book_cache');
    const state = { cols: '*', rows: [...table.values()], error: null };
    const api = {
      select(cols) { state.cols = cols; log.selects.push(cols); if (!migrated && /publisher|language/.test(cols)) state.error = { code: '42703', message: 'no such column' }; return api; },
      in(column, values) { state.rows = [...table.values()].filter((r) => values.includes(r[column])); return api; },
      eq(column, value) { state.rows = [...table.values()].filter((r) => r[column] === value); return api; },
      ilike() { state.rows = []; return api; },
      or() { state.rows = [...table.values()]; return api; },
      limit() { return api; },
      upsert(list) {
        log.upserts.push(list);
        if (failWrites) state.error = { code: 'XX', message: 'write failed' };
        else if (!migrated && list.some((r) => EDITION.some((c) => c in r))) state.error = { code: 'PGRST204', message: 'column not in schema cache' };
        else state.rows = list.map((r) => { const row = { ...(table.get(r.source_id) || {}), ...r, id: table.get(r.source_id)?.id || `new${++counter}` }; table.set(r.source_id, row); return row; });
        return api;
      },
      then(resolve) { resolve(state.error ? { data: null, error: state.error } : { data: state.rows, error: null }); },
    };
    return api;
  };
  const rpcFn = async () => {
    log.rpcCalls++;
    if (rpc === 'missing') return { data: null, error: { code: 'PGRST202', message: 'function not found' } };
    return { data: [...table.values()], error: null };
  };
  return { client: { from, rpc: rpcFn }, table, log };
}

const volume = (id, title, author, info = {}) => ({ id, volumeInfo: { title, authors: [author], publisher: 'Ace', publishedDate: '2003', language: 'en', pageCount: 300, imageLinks: { thumbnail: `https://books.google.com/x?id=${id}` }, ...info } });
const doc = (key, title, author, extra = {}) => ({ key: `/works/${key}`, title, author_name: [author], first_publish_year: 1965, cover_i: 7, readinglog_count: 4000, ...extra });
const google = (items, totalItems = 300) => async () => ({ items, totalItems });
const openLibrary = (docs, numFound = 900) => async () => ({ docs, numFound });
const down = (message = 'boom') => async () => { throw new Error(message); };

test('Google Books and Open Library are searched together, ranked together, and one book comes out once', async () => {
  const { client } = makeClient();
  const calls = [];
  const result = await searchBooksWithCache('dune', client, {
    lang: 'en',
    sources: {
      google: async (q, max, start) => { calls.push(['google', q, max, start]); return { items: start === 0 ? [volume('g1', 'Dune', 'Frank Herbert'), volume('g2', 'Dune Activity Book', 'Maida Silverman')] : [], totalItems: 50 }; },
      openLibrary: async (q, limit, offset) => { calls.push(['ol', q, limit, offset]); return { docs: [doc('OL1W', 'Dune', 'Frank Herbert'), doc('OL2W', 'Dune Messiah', 'Frank Herbert')], numFound: 900 }; },
    },
  });
  assert.deepEqual(calls.sort(), [['google', 'dune', 20, 0], ['google', 'dune', 20, 20], ['ol', 'dune', 24, 0]].sort());
  const titles = result.books.map((b) => b.title);
  assert.equal(titles.filter((t) => t === 'Dune').length, 1, 'the same book from both catalogues is one result');
  assert.deepEqual(titles.slice(0, 2), ['Dune', 'Dune Messiah']);
  const dune = result.books[0];
  assert.equal(dune.edition_count, 2);
  assert.ok(dune.id && dune.description !== undefined);
  assert.equal(dune.source_id, 'g1', 'the Google copy, which has the page count and a publisher, is the one that opens');
  assert.equal(result.source, 'google');
  assert.equal(result.degraded, false);
});

test('only the books that are shown are saved', async () => {
  const { client, log } = makeClient();
  const items = Array.from({ length: 20 }, (_, i) => volume(`g${i}`, `Dune Variant ${i}`, `Author ${i}`));
  const result = await searchBooksWithCache('dune', client, { sources: { google: google(items), openLibrary: openLibrary([]) } });
  const written = log.upserts.flat();
  assert.equal(written.length, result.books.length + result.books.reduce((n, b) => n + b.editions.length, 0));
  assert.ok(result.books.length <= 30);
  assert.ok(written.every((row) => row.source_id && !('id' in row)));
});

test('a batch that has more says which comes next, and a later batch asks further along and skips the saved books', async () => {
  const full = Array.from({ length: 20 }, (_, i) => volume(`a${i}`, `Gothic ${i}`, `Writer ${i}`));
  const first = makeClient();
  const one = await searchBooksWithCache('gothic', first.client, { sources: { google: google(full), openLibrary: openLibrary([]) } });
  assert.equal(one.next, 1);
  assert.equal(first.log.rpcCalls, 1, 'the first batch looks at what is saved');

  const later = makeClient();
  const seen = [];
  const two = await searchBooksWithCache('gothic', later.client, {
    after: 1,
    sources: { google: async (q, max, start) => { seen.push(start); return { items: [volume('b1', 'Gothic Later', 'Someone')] }; }, openLibrary: async (q, limit, offset) => { seen.push(`ol${offset}`); return { docs: [] }; } },
  });
  assert.deepEqual(seen.sort(), [40, 60, 'ol24'].sort());
  assert.equal(later.log.rpcCalls, 0, 'later batches go beyond what is saved');
  assert.equal(two.next, null, 'short pages: nothing more to offer');

  const stale = await searchBooksWithCache('gothic', makeClient().client, { after: 4, sources: { google: google(full), openLibrary: openLibrary([]) } });
  assert.equal(stale.next, null, 'after two hundred results the answers are noise, so no more are offered');
});

test('when one catalogue is down the other answers, and the page is told', quiet(async () => {
  const items = [volume('g1', 'Dune', 'Frank Herbert')];
  const a = await searchBooksWithCache('dune', makeClient().client, { sources: { google: down(), openLibrary: openLibrary([doc('OL1W', 'Dune', 'Frank Herbert')]) } });
  assert.equal(a.books.length, 1);
  assert.equal(a.degraded, true);
  assert.equal(a.source, 'openlibrary');

  const b = await searchBooksWithCache('dune', makeClient().client, { sources: { google: google(items), openLibrary: down() } });
  assert.equal(b.books.length, 1);
  assert.equal(b.degraded, true);
  assert.equal(b.source, 'google');
}));

test('when every catalogue is down that is an error, not an empty answer, unless saved books can stand in', quiet(async () => {
  await assert.rejects(
    () => searchBooksWithCache('dune', makeClient().client, { sources: { google: down(), openLibrary: down() } }),
    (error) => error.status === 502
  );
  const withSaved = makeClient({ rows: [{ source_id: 'old', title: 'Dune', author: 'Frank Herbert' }] });
  const result = await searchBooksWithCache('dune', withSaved.client, { sources: { google: down(), openLibrary: down() } });
  assert.deepEqual(result.books.map((b) => b.title), ['Dune']);
  assert.equal(result.degraded, true);
  assert.equal(result.source, 'cache');
}));

test('a search nothing answers is an empty answer, not an error', async () => {
  const result = await searchBooksWithCache('zzzzqqqq', makeClient().client, { sources: { google: google([]), openLibrary: openLibrary([]) } });
  assert.deepEqual(result.books, []);
  assert.equal(result.next, null);
});

test('plenty of saved books that plainly answer a title mean nobody else is asked', async () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({ source_id: `s${i}`, title: i === 0 ? 'Dune' : `Dune Part ${i}`, author: 'Frank Herbert' }));
  const { client } = makeClient({ rows });
  const result = await searchBooksWithCache('dune', client, { sources: { google: down('should not be asked'), openLibrary: down('should not be asked') } });
  assert.equal(result.source, 'cache');
  assert.equal(result.next, 0, 'more is still on offer: the others have not been asked yet');
  assert.equal(result.books[0].title, 'Dune');
});

test('an ISBN that is saved is answered from what is saved; otherwise it is one question, and a few lookalikes at most', async () => {
  const saved = makeClient({ rows: [{ source_id: 's1', title: 'Dune', author: 'Frank Herbert', isbn: '9780441172719' }] });
  const hit = await searchBooksWithCache('978-0-441-17271-9', saved.client, { sources: { google: down('no'), openLibrary: down('no') } });
  assert.equal(hit.books.length, 1);

  const asked = [];
  const miss = await searchBooksWithCache('9780441172719', makeClient().client, {
    sources: {
      google: async (q, max, start) => { asked.push(['google', q, start]); return { items: Array.from({ length: 6 }, (_, i) => volume(`x${i}`, `Other ${i}`, `Author ${i}`)) }; },
      openLibrary: async (q) => { asked.push(['ol', q]); return { docs: [] }; },
    },
  });
  assert.deepEqual(asked.sort(), [['google', '9780441172719', 0], ['ol', 'isbn:9780441172719']].sort());
  assert.ok(miss.books.length <= 3);
  assert.equal(miss.next, null);
});

test('without migration 005 the search still works: no ranked lookup, and the new facts are left out of what is saved', quiet(async () => {
  const { client, log } = makeClient({ migrated: false, rpc: 'missing', rows: [{ source_id: 'old', title: 'Dune Messiah', author: 'Frank Herbert' }] });
  const result = await searchBooksWithCache('dune', client, { sources: { google: google([volume('g1', 'Dune', 'Frank Herbert')]), openLibrary: openLibrary([]) } });
  assert.deepEqual(result.books.map((b) => b.title).sort(), ['Dune', 'Dune Messiah']);
  const written = log.upserts.flat();
  assert.ok(written.length >= 1);
  assert.ok(written.every((row) => !('publisher' in row) && !('popularity' in row) && !('language' in row) && !('subtitle' in row)));
}));

test('with migration 005 the edition facts are saved, and a book saved before it gets them filled in', async () => {
  const old = { source_id: 'g1', title: 'Dune', author: 'Frank Herbert', publisher: null, language: null };
  const { client, log, table } = makeClient({ rows: [old] });
  await searchBooksWithCache('dune', client, { sources: { google: google([volume('g1', 'Dune', 'Frank Herbert', { publisher: 'Ace', ratingsCount: 12 })]), openLibrary: openLibrary([]) } });
  const row = log.upserts.flat().find((r) => r.source_id === 'g1');
  assert.ok(row, 'the saved book was refreshed');
  assert.equal(row.publisher, 'Ace');
  assert.equal(row.popularity, 12);
  assert.equal(table.get('g1').id, 'saved0', 'and it kept its id');
});

test('a book that cannot be saved cannot be opened, so it is left out', quiet(async () => {
  const { client } = makeClient({ failWrites: true });
  const result = await searchBooksWithCache('dune', client, { sources: { google: google([volume('g1', 'Dune', 'Frank Herbert')]), openLibrary: openLibrary([]) } });
  assert.deepEqual(result.books, []);
}));

test('catalogue entries are normalised to what the cache stores', () => {
  const v = normalizeVolume(volume('g1', 'Circe', 'Madeline Miller', { subtitle: 'A Novel', ratingsCount: 40, language: 'und' }));
  assert.deepEqual({ subtitle: v.subtitle, publisher: v.publisher, language: v.language, popularity: v.popularity, pages: v.pages, date: v.publication_date }, { subtitle: 'A Novel', publisher: 'Ace', language: null, popularity: 40, pages: 300, date: '2003-01-01' });
  const o = normalizeOpenLibraryDoc({ key: '/works/OL1W', title: 'Circe', author_name: ['Madeline Miller'], language: ['eng'], publisher: ['Little, Brown'], readinglog_count: 1125, ratings_count: 109 });
  assert.deepEqual({ source: o.source_id, publisher: o.publisher, language: o.language, popularity: o.popularity }, { source: 'ol:/works/OL1W', publisher: 'Little, Brown', language: 'en', popularity: 1234 });
  assert.equal(normalizeOpenLibraryDoc({ key: 'k', title: 't', language: ['eng', 'fre'] }).language, null, 'a work in several languages says nothing about this one');
  assert.equal(normalizeOpenLibraryDoc({ key: 'k', title: 't' }).popularity, null);
});

test('an imported row is only matched to a book that is plainly the same one', quiet(async () => {
  const realFetch = globalThis.fetch;
  process.env.GOOGLE_BOOKS_API_KEY = 'test';
  const answers = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    answers.push(u.includes('googleapis') ? 'google' : 'ol');
    if (u.includes('googleapis')) return Response.json({ items: [volume('g9', 'Dune Messiah', 'Frank Herbert'), volume('g1', 'Dune', 'Frank Herbert')] });
    return Response.json({ docs: [] });
  };
  try {
    const { client } = makeClient();
    const book = await findOrCacheBook({ title: 'Dune (Dune Chronicles, #1)', author: 'Frank Herbert', isbn: '' }, client);
    assert.equal(book?.title, 'Dune', 'not Dune Messiah, which a looser match would have picked first');
    const wrong = await findOrCacheBook({ title: 'Dune', author: 'Someone Else', isbn: '' }, makeClient().client);
    assert.equal(wrong, null, 'a book by another author is not the book');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_BOOKS_API_KEY;
  }
}));
