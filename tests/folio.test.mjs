import test from 'node:test';
import assert from 'node:assert/strict';
import { pickThreads } from '../lib/folio.js';
import { withProgress, withRating, withShelf, withStatus, withTag, withoutInscription, withoutSession, withoutTag } from '../lib/folio-state.js';

const A = 'a0000000-0000-4000-8000-000000000001';
const B = 'b0000000-0000-4000-8000-000000000002';
const C = 'c0000000-0000-4000-8000-000000000003';
const D = 'd0000000-0000-4000-8000-000000000004';

test('threads: one per neighbour, the strongest kind wins, best first, capped', () => {
  const rows = [
    { connection_type: 'shared_genre', weight: 0.5, label: null, from_book_id: A, to_book_id: B, from_book: { id: A, title: 'A' }, to_book: { id: B, title: 'Bee' } },
    { connection_type: 'shared_tag', weight: 2, label: null, from_book_id: B, to_book_id: A, from_book: { id: B, title: 'Bee' }, to_book: { id: A, title: 'A' } },
    { connection_type: 'manual', weight: 1, label: 'both lonely', from_book_id: A, to_book_id: C, from_book: { id: A, title: 'A' }, to_book: { id: C, title: 'Cee' } },
    { connection_type: 'shared_genre', weight: 1, label: null, from_book_id: D, to_book_id: A, from_book: { id: D, title: 'Dee' }, to_book: { id: A, title: 'A' } },
  ];
  const threads = pickThreads(rows, A);
  assert.deepEqual(threads.map((t) => [t.title, t.type]), [['Cee', 'manual'], ['Bee', 'shared_tag'], ['Dee', 'shared_genre']]);
  assert.equal(threads[0].label, 'both lonely');
  assert.equal(pickThreads(rows, A, 2).length, 2);
  assert.ok(!('rank' in threads[0]) && !('weight' in threads[0]));
});

test('threads: a book is never joined to itself, and a missing neighbour is skipped', () => {
  const rows = [
    { connection_type: 'manual', weight: 1, label: null, from_book_id: A, to_book_id: A, from_book: { id: A, title: 'A' }, to_book: { id: A, title: 'A' } },
    { connection_type: 'manual', weight: 1, label: null, from_book_id: A, to_book_id: B, from_book: { id: A, title: 'A' }, to_book: null },
  ];
  assert.deepEqual(pickThreads(rows, A), []);
});

const FOLIO = () => ({
  book: { id: A, title: 'Rebecca', author: 'du Maurier', cover_url: null, pages: 380, genres: [], description: null, isbn: null, source_id: 'x' },
  entry: { id: 'e1', book_id: A, status: 'want', rating: null, progress: 0, started_at: null, finished_at: null, created_at: '', updated_at: '' },
  inscriptions: [{ id: 'i1', book_id: A, content: 'x', quote: null, page_number: null, tags: [], created_at: '' }, { id: 'i2', book_id: A, content: 'y', quote: null, page_number: null, tags: [], created_at: '' }],
  sessions: [],
  shelves: [{ id: 's1', name: 'Autumn', has_book: false }, { id: 's2', name: 'Slow', has_book: true }],
  threads: [],
  tags: [{ tag: 'gothic', source: 'book' }, { tag: 'memory', source: 'inscription' }, { tag: 'fear', source: 'both' }],
});

test('optimistic updates: status sets the start and finish dates, and never mutates the input', () => {
  const folio = FOLIO();
  const reading = withStatus(folio, 'reading', '2026-10-06');
  assert.equal(reading.entry.status, 'reading');
  assert.equal(reading.entry.started_at, '2026-10-06');
  assert.equal(folio.entry.status, 'want', 'the original is untouched');

  const done = withStatus(reading, 'read', '2026-10-20');
  assert.equal(done.entry.finished_at, '2026-10-20');
  assert.equal(done.entry.started_at, '2026-10-06', 'an existing start date is kept');
});

test('optimistic updates: a book that is not in the library yet is left for the server to add', () => {
  const folio = { ...FOLIO(), entry: null };
  assert.equal(withStatus(folio, 'want', '2026-10-06'), folio);
});

test('optimistic updates: rating, progress, shelves and inscriptions', () => {
  const folio = withStatus(FOLIO(), 'reading', '2026-10-06');
  assert.equal(withRating(folio, 4.5).entry.rating, 4.5);
  assert.equal(withRating(folio, null).entry.rating, null);
  assert.equal(withProgress(folio, 212).entry.progress, 212);
  assert.equal(withProgress(folio, -5).entry.progress, 0);

  const onShelf = withShelf(folio, 's1', true);
  assert.deepEqual(onShelf.shelves.map((s) => s.has_book), [true, true]);
  assert.deepEqual(withShelf(onShelf, 's2', false).shelves.map((s) => s.has_book), [true, false]);

  assert.deepEqual(withoutInscription(folio, 'i1').inscriptions.map((e) => e.id), ['i2']);
});

test('optimistic updates: removing a session takes its pages off the progress', () => {
  const folio = withProgress({ ...FOLIO(), sessions: [{ id: 's1', book_id: A, pages_read: 20, duration_minutes: null, session_date: '2026-10-06' }, { id: 's2', book_id: A, pages_read: null, duration_minutes: 30, session_date: '2026-10-05' }] }, 100);
  const out = withoutSession(folio, 's1');
  assert.equal(out.entry.progress, 80);
  assert.deepEqual(out.sessions.map((s) => s.id), ['s2']);
  // A session counted in minutes, or one that is not there, changes nothing about progress.
  assert.equal(withoutSession(folio, 's2').entry.progress, 100);
  assert.equal(withoutSession(folio, 'nope'), folio);
  assert.equal(withoutSession({ ...folio, entry: { ...folio.entry, progress: 10 } }, 's1').entry.progress, 0, 'never below zero');
});

test('optimistic updates pass undefined and unshelved books through untouched', () => {
  assert.equal(withRating(undefined, 3), undefined);
  assert.equal(withProgress(undefined, 3), undefined);
  assert.equal(withShelf(undefined, 's', true), undefined);
  const unshelved = { ...FOLIO(), entry: null };
  assert.equal(withRating(unshelved, 3), unshelved);
  assert.equal(withProgress(unshelved, 3), unshelved);
});

test('optimistic tags: adding a tag, including one that was only on an inscription', () => {
  const folio = FOLIO();
  assert.deepEqual(withTag(folio, 'love').tags.map((t) => [t.tag, t.source]), [['gothic', 'book'], ['memory', 'inscription'], ['fear', 'both'], ['love', 'book']]);
  assert.equal(withTag(folio, 'memory').tags.find((t) => t.tag === 'memory').source, 'both');
  assert.equal(withTag(folio, 'gothic'), folio, 'already a quick tag: nothing changes');
  assert.equal(withTag(folio, 'fear'), folio);
  assert.equal(folio.tags.length, 3, 'the original is untouched');
});

test('optimistic tags: removing a quick tag keeps it if an inscription still has it', () => {
  const folio = FOLIO();
  assert.deepEqual(withoutTag(folio, 'gothic').tags.map((t) => t.tag), ['memory', 'fear']);
  assert.equal(withoutTag(folio, 'fear').tags.find((t) => t.tag === 'fear').source, 'inscription');
  assert.equal(withTag(undefined, 'x'), undefined);
  assert.equal(withoutTag(undefined, 'x'), undefined);
});
