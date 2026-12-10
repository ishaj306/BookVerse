import test from 'node:test';
import assert from 'node:assert/strict';
import { booksSharing, countTags, diffTags, tagsByBook } from '../lib/tags.js';
import { fetchAll, isMissingRelation } from '../lib/db.js';

const A = 'a';
const B = 'b';
const C = 'c';

const bookTags = [{ book_id: A, tag: 'gothic' }, { book_id: A, tag: 'Memory' }, { book_id: B, tag: 'gothic' }];
const journal = [
  { book_id: A, tags: ['memory', 'fear'] },
  { book_id: B, tags: ['grief', 'GRIEF'] },
  { book_id: C, tags: ['gothic'] },
  { book_id: C, tags: null },
];

test('a book\'s tags are its quick tags plus its inscription tags, and remember where each came from', () => {
  const byBook = tagsByBook(bookTags, journal);
  assert.deepEqual(Object.fromEntries(byBook.get(A)), { gothic: 'book', memory: 'both', fear: 'inscription' });
  assert.deepEqual(Object.fromEntries(byBook.get(B)), { gothic: 'book', grief: 'inscription' });
  assert.deepEqual(Object.fromEntries(byBook.get(C)), { gothic: 'inscription' });
});

test('tags are normalised, and books outside the library are ignored when asked', () => {
  const only = new Set([A, B]);
  const byBook = tagsByBook(bookTags, journal, only);
  assert.equal(byBook.has(C), false);
  assert.equal(tagsByBook([{ book_id: A, tag: '  #Gothic ' }], []).get(A).get('gothic'), 'book');
  assert.equal(tagsByBook([{ book_id: A, tag: '#' }], []).has(A), false, 'an empty tag is dropped');
});

test('tag counts are per book, most used first, with an optional prefix', () => {
  const byBook = tagsByBook(bookTags, journal);
  // Ties are broken alphabetically: fear, grief and memory are each on one book.
  assert.deepEqual(countTags(byBook).slice(0, 2), [{ tag: 'gothic', count: 3 }, { tag: 'fear', count: 1 }]);
  assert.deepEqual(countTags(byBook, 'g').map((t) => t.tag), ['gothic', 'grief']);
  assert.deepEqual(countTags(byBook, 'zzz'), []);
  // The same tag on two inscriptions of one book still counts that book once.
  assert.equal(countTags(tagsByBook([], [{ book_id: A, tags: ['x'] }, { book_id: A, tags: ['x'] }])).find((t) => t.tag === 'x').count, 1);
});

test('diffTags says what to add and what to remove', () => {
  assert.deepEqual(diffTags(['a', 'b'], ['b', 'c', 'c']), { add: ['c'], remove: ['a'] });
  assert.deepEqual(diffTags([], ['x', 'y']), { add: ['x', 'y'], remove: [] });
  assert.deepEqual(diffTags(['x'], []), { add: [], remove: ['x'] });
  assert.deepEqual(diffTags(['x'], ['x']), { add: [], remove: [] });
});

test('booksSharing finds which other books these tags would join', () => {
  const byBook = tagsByBook(bookTags, journal);
  const found = booksSharing(byBook, ['gothic', 'memory'], A);
  assert.deepEqual(found, [{ id: B, shared: ['gothic'] }, { id: C, shared: ['gothic'] }]);
  assert.deepEqual(booksSharing(byBook, ['fear'], A), [], 'the book itself is excluded');
  assert.deepEqual(booksSharing(byBook, ['gothic'], undefined, 1).length, 1, 'limited');
});

test('fetchAll reads past the page size', async () => {
  const all = Array.from({ length: 2300 }, (_, i) => ({ i }));
  const rows = await fetchAll(() => ({ range: async (from, to) => ({ data: all.slice(from, to + 1), error: null }) }));
  assert.equal(rows.length, 2300);
  await assert.rejects(fetchAll(() => ({ range: async () => ({ data: null, error: new Error('boom') }) })), /boom/);
});

test('a missing table or column is recognised, other errors are not', () => {
  assert.equal(isMissingRelation({ code: '42P01' }), true);
  assert.equal(isMissingRelation({ code: 'PGRST205' }), true);
  assert.equal(isMissingRelation({ code: '23505' }), false);
  assert.equal(isMissingRelation(null), false);
});
