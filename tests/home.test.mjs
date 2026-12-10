import test from 'node:test';
import assert from 'node:assert/strict';
import { withLoggedPages, withStartedReading, withoutReading } from '../lib/home-state.js';

const book = (id) => ({ id, title: id, author: null, cover_url: null, pages: 300, genres: [] });
const HOME = (over = {}) => ({
  analytics: {
    year: 2026,
    booksReadCount: 9,
    totalPages: 1000,
    heatmapData: { '2026-10-05': { pages: 30, minutes: 0, sessions: 1 } },
    streak: { current: 4, longest: 12 },
    currentlyReading: [{ id: 'u1', book_id: 'a', progress: 100, started_at: null, book: book('a') }, { id: 'u2', book_id: 'b', progress: 10, started_at: null, book: book('b') }],
    goals: [],
    ...over,
  },
  stars: [],
  edges: [],
  inscriptions: [],
  upNext: [{ id: 'u3', book_id: 'c', progress: 0, started_at: null, book: book('c') }],
});

test('logging pages moves the book, today, the total and (on a first session of the day) the streak', () => {
  const home = HOME();
  const out = withLoggedPages(home, 'a', 25, '2026-10-06');
  assert.equal(out.analytics.currentlyReading[0].progress, 125);
  assert.equal(out.analytics.currentlyReading[1].progress, 10, 'other books are untouched');
  assert.equal(out.analytics.totalPages, 1025);
  assert.deepEqual(out.analytics.heatmapData['2026-10-06'], { pages: 25, minutes: 0, sessions: 1 });
  assert.deepEqual(out.analytics.streak, { current: 5, longest: 12 });
  assert.equal(home.analytics.totalPages, 1000, 'the original is untouched');
});

test('a second session on the same day does not extend the streak again', () => {
  const once = withLoggedPages(HOME(), 'a', 25, '2026-10-06');
  const twice = withLoggedPages(once, 'a', 10, '2026-10-06');
  assert.equal(twice.analytics.streak.current, 5);
  assert.equal(twice.analytics.heatmapData['2026-10-06'].pages, 35);
  assert.equal(twice.analytics.heatmapData['2026-10-06'].sessions, 2);
});

test('a first ever session starts a streak and can set a new best', () => {
  const out = withLoggedPages(HOME({ streak: { current: 0, longest: 0 }, heatmapData: {} }), 'a', 5, '2026-10-06');
  assert.deepEqual(out.analytics.streak, { current: 1, longest: 1 });
  const record = withLoggedPages(HOME({ streak: { current: 12, longest: 12 } }), 'a', 5, '2026-10-06');
  assert.deepEqual(record.analytics.streak, { current: 13, longest: 13 });
});

test('taking pages back (undo) puts everything as it was', () => {
  const home = HOME();
  const back = withLoggedPages(withLoggedPages(home, 'a', 25, '2026-10-06'), 'a', -25, '2026-10-06');
  assert.deepEqual(back.analytics.currentlyReading, home.analytics.currentlyReading);
  assert.equal(back.analytics.totalPages, 1000);
  assert.equal(back.analytics.heatmapData['2026-10-06'], undefined);
  assert.deepEqual(back.analytics.streak, home.analytics.streak);
  assert.equal(withLoggedPages(HOME(), 'a', -999, '2026-10-05').analytics.currentlyReading[0].progress, 0, 'never below zero');
});

test('starting a book from "up next" and finishing one', () => {
  const started = withStartedReading(HOME(), 'c');
  assert.deepEqual(started.analytics.currentlyReading.map((r) => r.book_id), ['c', 'a', 'b']);
  assert.deepEqual(started.upNext, []);
  const unchanged = HOME();
  assert.equal(withStartedReading(unchanged, 'zzz'), unchanged);

  const done = withoutReading(HOME(), 'a');
  assert.deepEqual(done.analytics.currentlyReading.map((r) => r.book_id), ['b']);
  assert.equal(withLoggedPages(undefined, 'a', 1, 'x'), undefined);
  assert.equal(withStartedReading(undefined, 'a'), undefined);
  assert.equal(withoutReading(undefined, 'a'), undefined);
});
