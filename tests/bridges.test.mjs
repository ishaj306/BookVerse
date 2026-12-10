import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgePairs, pickSuggestions, subjectQuery } from '../lib/bridges.js';
import { findBridgeBooks } from '../lib/next-reads.js';
import { fakeSupabase } from './helpers/fake-supabase.mjs';

const books = (count, make) => Array.from({ length: count }, (_, i) => make(i));
/** A library: 12 gothic, 12 romance (3 of them both), 8 myth, 6 classics, and everything is fiction. */
function library() {
  return [
    ...books(9, (i) => ({ title: `Gothic ${i}`, author: `G${i}`, tags: ['gothic'], genres: ['fiction'] })),
    ...books(3, (i) => ({ title: `Gothic romance ${i}`, author: `GR${i}`, tags: ['gothic', 'romance'], genres: ['fiction'] })),
    ...books(9, (i) => ({ title: `Romance ${i}`, author: `R${i}`, tags: ['romance'], genres: ['fiction'] })),
    ...books(8, (i) => ({ title: `Myth ${i}`, author: `M${i}`, tags: ['myth'], genres: ['fiction'] })),
    ...books(6, (i) => ({ title: `Classic ${i}`, author: `C${i}`, tags: ['classics'], genres: ['fiction'] })),
  ];
}

test('the pairs offered are themes the reader reads plenty of, and rarely together', () => {
  const pairs = bridgePairs(library());
  assert.ok(pairs.length >= 1 && pairs.length <= 3);
  const names = pairs.map((p) => [p.a, p.b].sort().join('+'));
  assert.ok(names.includes('gothic+myth') || names.includes('myth+romance'), `got ${names.join(', ')}`);
  assert.ok(pairs.every((p) => p.together <= 0.35 * Math.min(p.countA, p.countB)));
  assert.ok(!pairs.some((p) => p.a === 'fiction' || p.b === 'fiction'), 'a genre held by every book says nothing');
  assert.equal(pairs[0].together, 0, 'a pair never read together comes first');
});

test('themes that are mostly the same books are not a gap, and no theme is used more than twice', () => {
  const same = books(10, (i) => ({ title: `T${i}`, tags: ['a', 'b'], genres: [] }));
  assert.deepEqual(bridgePairs([...same, ...books(4, (i) => ({ title: `U${i}`, tags: [], genres: [] }))]), []);

  const many = books(60, (i) => ({ title: `B${i}`, tags: [`t${i % 6}`], genres: [] }));
  const pairs = bridgePairs(many, { max: 10, pool: 6 });
  const uses = new Map();
  for (const p of pairs) for (const t of [p.a, p.b]) uses.set(t, (uses.get(t) ?? 0) + 1);
  assert.ok([...uses.values()].every((n) => n <= 2));
});

test('a small library has no gaps to see', () => {
  assert.deepEqual(bridgePairs(library().slice(0, 5)), []);
  assert.deepEqual(bridgePairs([]), []);
});

test('the question put to the catalogue is two subjects, and quotes in a tag cannot break it', () => {
  assert.equal(subjectQuery('gothic', 'romance'), 'subject:"gothic" AND subject:"romance"');
  assert.equal(subjectQuery('say "hi"', 'back\\slash'), 'subject:"say  hi" AND subject:"back slash"'.replace('say  hi', 'say hi'));
});

test('what is offered: not a book already owned, each book once, the best known first, study guides last, a few per pair', () => {
  const pair = { a: 'gothic', b: 'romance', together: 0, countA: 5, countB: 5 };
  const found = [
    { pair, books: [
      { title: 'Summary of Rebecca', author: 'Instaread' },
      { title: 'Rebecca', author: 'Daphne du Maurier', cover_url: 'u', popularity: 900 },
      { title: 'Jane Eyre', author: 'Charlotte Brontë', cover_url: 'u', popularity: 5000 },
      { title: 'Wuthering Heights', author: 'Emily Brontë', cover_url: 'u', popularity: 4000 },
      { title: 'Northanger Abbey', author: 'Jane Austen', cover_url: 'u', popularity: 100 },
    ] },
    { pair: { ...pair, a: 'myth' }, books: [{ title: 'Jane Eyre', author: 'Charlotte Brontë', cover_url: 'u', popularity: 5000 }, { title: 'Circe', author: 'Madeline Miller', cover_url: 'u', popularity: 3000 }] },
  ];
  const owned = [{ title: 'Wuthering Heights', author: 'Emily Brontë' }];
  const picked = pickSuggestions(found, owned, { per: 2 });
  assert.deepEqual(picked.map((p) => p.book.title), ['Jane Eyre', 'Rebecca', 'Circe']);
  assert.deepEqual(picked[0].joins, ['gothic', 'romance']);
  assert.deepEqual(picked[2].joins, ['myth', 'romance']);
});

test('the books offered are saved in the cache, and the answer says what each one joins', async () => {
  const sb = fakeSupabase({ book_cache: [] });
  const asked = [];
  const result = await findBridgeBooks(library(), sb, {
    openLibrary: async (query, limit, offset, options) => {
      asked.push([query, options]);
      return { docs: [
        { key: '/works/OL1W', title: 'Rebecca', author_name: ['Daphne du Maurier'], cover_i: 1, readinglog_count: 900, first_publish_year: 1938 },
        { key: '/works/OL2W', title: 'Circe', author_name: ['Madeline Miller'], cover_i: 2, readinglog_count: 800, first_publish_year: 2018 },
      ] };
    },
  });
  assert.ok(asked.length >= 1);
  assert.ok(asked.every(([query, options]) => /^subject:".+" AND subject:".+"$/.test(query) && options.sort === 'rating'));
  assert.ok(result.suggestions.length >= 2);
  assert.equal(result.reason, null);
  const [first] = result.suggestions;
  assert.ok(first.id && first.title && Array.isArray(first.joins) && first.joins.length === 2);
  const written = sb.tables.book_cache;
  assert.ok(written.length >= 2);
  assert.ok(written.every((row) => row.source_id.startsWith('ol:') && !('edition_count' in row) && !('editions' in row)), 'only the columns of the cache are written');
});

test('with nothing to offer it says why: too few books, no gap, or no answer', async () => {
  const sb = fakeSupabase({ book_cache: [] });
  assert.deepEqual(await findBridgeBooks(library().slice(0, 4), sb), { suggestions: [], reason: 'few' });
  const sameBooks = books(10, (i) => ({ title: `T${i}`, tags: ['a', 'b'], genres: [] }));
  assert.deepEqual(await findBridgeBooks(sameBooks, sb), { suggestions: [], reason: 'none' });

  const quiet = console.error;
  console.error = () => {};
  try {
    const offline = await findBridgeBooks(library(), sb, { openLibrary: async () => { throw new Error('down'); } });
    assert.deepEqual(offline, { suggestions: [], reason: 'offline' });
    const empty = await findBridgeBooks(library(), sb, { openLibrary: async () => ({ docs: [] }) });
    assert.deepEqual(empty, { suggestions: [], reason: 'none' });
    // One pair failing does not spoil the others.
    let calls = 0;
    const partly = await findBridgeBooks(library(), sb, {
      openLibrary: async () => {
        calls++;
        if (calls === 1) throw new Error('down');
        return { docs: [{ key: `/works/OL${calls}W`, title: `Book ${calls}`, author_name: ['Someone'], cover_i: 1 }] };
      },
    });
    assert.ok(partly.suggestions.length >= 1);
  } finally {
    console.error = quiet;
  }
});
