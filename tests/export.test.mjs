import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExport, chunk, exportFileName, EXPORT_FORMAT } from '../lib/export.js';

const BOOKS = new Map([
  ['b1', { id: 'b1', title: 'Rebecca', author: 'Daphne du Maurier', isbn: '9780380730407' }],
  ['b2', { id: 'b2', title: 'Circe', author: 'Madeline Miller', isbn: null }],
]);

test('chunk splits a list into short pieces', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
});

test('an export names every book and carries every kind of record', () => {
  const out = buildExport(
    {
      profile: { name: 'Isha', bio: 'Gothic novels', avatar_url: null, created_at: '2024-03-02T00:00:00Z' },
      library: [{ book_id: 'b1', status: 'read', rating: 5, progress: 380, started_at: '2026-01-02', finished_at: '2026-02-01', created_at: '2026-01-01T00:00:00Z' }],
      journal: [{ book_id: 'b1', content: 'The house watches her.', quote: null, page_number: 88, tags: ['memory'], created_at: '2026-01-20T00:00:00Z' }],
      sessions: [{ book_id: 'b1', session_date: '2026-01-05', pages_read: 30, duration_minutes: null }],
      shelves: [{ name: 'Autumn', description: null, shelf_books: [{ book_id: 'b1', added_at: '2026-02-02T00:00:00Z' }] }],
      connections: [{ from_book_id: 'b1', to_book_id: 'b2', label: 'both lonely' }],
      goals: [{ type: 'yearly_books', target: 26, year: 2026, deadline: null }],
      bookTags: [{ book_id: 'b1', tag: 'gothic' }],
    },
    BOOKS,
    new Date('2026-10-06T10:00:00Z')
  );

  assert.equal(out.format, EXPORT_FORMAT);
  assert.equal(out.exported_at, '2026-10-06T10:00:00.000Z');
  assert.equal(out.profile.name, 'Isha');
  assert.equal(out.profile.member_since, '2024-03-02T00:00:00Z');
  assert.deepEqual(out.library[0].book, { id: 'b1', title: 'Rebecca', author: 'Daphne du Maurier', isbn: '9780380730407' });
  assert.deepEqual(out.library[0].tags, ['gothic']);
  assert.equal(out.inscriptions[0].book.title, 'Rebecca');
  assert.deepEqual(out.inscriptions[0].tags, ['memory']);
  assert.equal(out.reading_sessions[0].pages_read, 30);
  assert.equal(out.shelves[0].books[0].title, 'Rebecca');
  assert.equal(out.threads[0].to.title, 'Circe');
  assert.equal(out.goals[0].target, 26);
  // Nothing internal leaks into the file.
  assert.ok(!JSON.stringify(out).includes('user_id'));
});

test('a book that is no longer cached is still listed by id, and empty accounts export cleanly', () => {
  const out = buildExport({ profile: null, journal: [{ book_id: 'gone', content: 'x', tags: null }] }, new Map());
  assert.equal(out.profile, null);
  assert.deepEqual(out.inscriptions[0].book, { id: 'gone' });
  assert.deepEqual(out.inscriptions[0].tags, []);
  assert.deepEqual(out.library, []);
});

test('the download is named after the day it was made', () => {
  assert.equal(exportFileName(new Date('2026-10-06T23:59:00Z')), 'bookverse-export-2026-10-06.json');
});
