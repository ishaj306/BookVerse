import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImportRows, sanitizeItem, uniqueByBook } from '../lib/import.js';
import { CHUNK_SIZE, chunkItems, planImport, skyPreview } from '../lib/import-plan.js';

const CSV = [
  'Book Id,Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review',
  '1,Rebecca,Daphne du Maurier,="0380730405",="9780380730407",5,380,2024/10/05,2024/09/01,"gothic, favorites, read",read,"Manderley.<br/>Always."',
  '2,Circe,Madeline Miller,,,4,393,2024/05/01,2024/04/01,"mythology, favorites",read,',
  '3,Piranesi,Susanna Clarke,,,0,272,,2024/06/01,to-read,to-read,',
  '4,The Secret History,Donna Tartt,,,0,559,,2024/07/01,currently-reading,currently-reading,',
  '5,,Nobody,,,0,0,,,,read,',
].join('\n');

test('a goodreads file is read in the browser and summarised before anything is saved', () => {
  const plan = planImport(CSV);
  assert.equal(plan.error, null);
  assert.equal(plan.total, 4);
  assert.equal(plan.skipped, 1, 'the row with no title');
  assert.deepEqual(plan.byStatus, { read: 2, reading: 1, want: 1 });
  assert.equal(plan.rated, 2);
  assert.equal(plan.reviews, 1);
  assert.deepEqual(plan.topTags[0], { tag: 'favorites', count: 2 });
  assert.equal(plan.tagCount, 3, 'gothic, favorites and mythology; the three goodreads shelves are not tags');
  assert.equal(plan.sample.length, 4);
});

test('a file that is not a goodreads export is turned away with a useful message', () => {
  assert.match(planImport('Name,Age\nA,1').error, /Title column/);
  assert.match(planImport('').error, /empty/);
  assert.equal(planImport('Title\nCirce').error, null);
});

test('chunking and the live sky preview', () => {
  assert.equal(CHUNK_SIZE, 20);
  assert.deepEqual(chunkItems([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  const sky = skyPreview([
    { id: 'a', title: 'A', tags: ['x', 'y'] },
    { id: 'b', title: 'B', tags: ['y'] },
    { id: 'c', title: 'C', tags: ['z'] },
    { id: 'd', title: 'D' },
  ]);
  assert.deepEqual(sky.stars.map((s) => s.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(sky.edges, [{ source: 'a', target: 'b', type: 'shared_tag', weight: 1 }]);
  assert.equal(skyPreview(Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: 'x' }))).stars.length, 11);
});

test('rows sent by a browser are rebuilt field by field, never trusted', () => {
  const clean = sanitizeItem({ title: '  Rebecca ', author: 'X', isbn: '="9780380730407"', status: 'nonsense', rating: 9, pages: '300', finishedAt: '2024-02-30', startedAt: '2024-02-03', shelves: ['Gothic', '#gothic', 5, 'a'.repeat(100)], review: ' ok ', dateAdded: 'soon', extra: 'ignored' });
  assert.equal(clean.title, 'Rebecca');
  assert.equal(clean.isbn, '9780380730407');
  assert.equal(clean.status, 'want', 'unknown status falls back');
  assert.equal(clean.rating, null, 'out of range');
  assert.equal(clean.pages, 300, 'a numeric string is accepted');
  assert.equal(sanitizeItem({ title: 'x', pages: 'lots' }).pages, null);
  assert.equal(sanitizeItem({ title: 'x', pages: 2.5 }).pages, null, 'not a whole number');
  assert.equal(clean.finishedAt, null, 'an impossible date');
  assert.equal(clean.startedAt, '2024-02-03');
  assert.deepEqual(clean.shelves, ['gothic', 'a'.repeat(40)]);
  assert.equal(clean.review, 'ok');
  assert.equal('extra' in clean, false);
  assert.equal(sanitizeItem({ title: '   ' }), null);
  assert.equal(sanitizeItem(null), null);
  assert.equal(sanitizeItem('x'), null);
});

test('import rows carry the import id, the review is dated when it was read, and tags follow the shelves', () => {
  const item = { title: 'Rebecca', author: null, isbn: null, status: 'read', rating: 5, pages: null, finishedAt: '2024-10-05', startedAt: null, shelves: ['gothic', 'favorites'], review: 'Manderley.', dateAdded: '2024-09-01' };
  const wantOnly = { ...item, status: 'want', rating: null, finishedAt: null, shelves: [], review: null };
  const { userBooks, tags, journal } = buildImportRows({
    userId: 'u', importId: 'imp-1',
    matched: [{ item, book: { id: 'b1', pages: 380 } }, { item: wantOnly, book: { id: 'b2' } }],
  });
  assert.deepEqual(userBooks[0], { user_id: 'u', book_id: 'b1', status: 'read', rating: 5, finished_at: '2024-10-05', progress: 380, import_id: 'imp-1' });
  assert.deepEqual(userBooks[1], { user_id: 'u', book_id: 'b2', status: 'want', import_id: 'imp-1' });
  assert.deepEqual(tags.map((t) => t.tag), ['gothic', 'favorites']);
  assert.ok(tags.every((t) => t.import_id === 'imp-1' && t.book_id === 'b1'));
  assert.equal(journal.length, 1);
  assert.equal(journal[0].created_at, '2024-10-05T12:00:00.000Z');
  assert.equal(journal[0].content, 'Manderley.');

  // Without an import id (the column does not exist yet) nothing mentions it.
  const plain = buildImportRows({ userId: 'u', importId: null, matched: [{ item, book: { id: 'b1' } }] });
  assert.ok(!('import_id' in plain.userBooks[0]) && !('import_id' in plain.tags[0]) && !('import_id' in plain.journal[0]));
});

test('two goodreads rows that match one book are imported once', () => {
  const rows = [{ book: { id: 'a' }, n: 1 }, { book: { id: 'b' }, n: 2 }, { book: { id: 'a' }, n: 3 }];
  assert.deepEqual(uniqueByBook(rows).map((r) => r.n), [1, 2]);
});
