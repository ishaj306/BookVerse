import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStreak, dayNumber, monthOf, quarterOf } from '../lib/dates.js';
import { parseCsv } from '../lib/csv.js';
import { cleanDate, cleanIsbn, cleanReview, cleanShelves, mapGoodreadsRow } from '../lib/goodreads.js';
import { normalizeGenres } from '../lib/genres.js';
import { normalizeDate, normalizeVolume } from '../lib/google-books.js';
import { normalizeTags, optionalRating, isDateString, resolveToday } from '../lib/validate.js';

test('streaks: longest, current alive today or yesterday, dead otherwise', () => {
  const dates = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-10', '2026-09-11', '2026-09-11'];
  assert.deepEqual(computeStreak(dates, '2026-09-12'), { current: 2, longest: 3 });
  assert.deepEqual(computeStreak(dates, '2026-09-11'), { current: 2, longest: 3 });
  assert.deepEqual(computeStreak(dates, '2026-09-13'), { current: 0, longest: 3 });
  assert.deepEqual(computeStreak([], '2026-09-13'), { current: 0, longest: 0 });
});

test('streaks work across a year boundary and are timezone independent', () => {
  assert.equal(dayNumber('2027-01-01') - dayNumber('2026-12-31'), 1);
  assert.deepEqual(computeStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'), { current: 3, longest: 3 });
  assert.equal(monthOf('2026-03-09'), 3);
  assert.equal(quarterOf('2026-11-09'), '2026-Q4');
});

test('csv parser handles quotes, embedded commas/newlines, CRLF and BOM', () => {
  const csv = '﻿Title,Author,Notes\r\n"Circe","Miller, Madeline","line one\nline two"\r\n"Say ""hi""",X,\r\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Author, 'Miller, Madeline');
  assert.equal(rows[0].Notes, 'line one\nline two');
  assert.equal(rows[1].Title, 'Say "hi"');
  assert.equal(rows[1].Notes, '');
});

test('goodreads rows map to statuses, ratings, dates and isbns', () => {
  assert.equal(cleanIsbn('="9780316556347"'), '9780316556347');
  assert.equal(cleanIsbn('="1234"'), null);
  assert.equal(cleanDate('2023/05/14'), '2023-05-14');
  assert.equal(cleanDate('nonsense'), null);

  const read = mapGoodreadsRow({
    Title: 'Circe',
    Author: 'Madeline Miller',
    ISBN13: '="9780316556347"',
    'Exclusive Shelf': 'read',
    'My Rating': '5',
    'Date Read': '2023/05/14',
    'Number of Pages': '393',
  });
  assert.deepEqual(read, {
    title: 'Circe',
    author: 'Madeline Miller',
    isbn: '9780316556347',
    status: 'read',
    rating: 5,
    pages: 393,
    finishedAt: '2023-05-14',
    startedAt: null,
    shelves: [],
    review: null,
    dateAdded: null,
  });

  const want = mapGoodreadsRow({ Title: 'Rebecca', 'Exclusive Shelf': 'to-read', 'My Rating': '0' });
  assert.equal(want.status, 'want');
  assert.equal(want.rating, null);
  assert.equal(mapGoodreadsRow({ Title: '' }), null);
});

test('genres are split, lowercased and filtered', () => {
  assert.deepEqual(
    normalizeGenres(['Fiction / Romance / General', 'Fiction / Gothic']).sort(),
    ['fiction', 'gothic', 'romance']
  );
});

test('google publication dates are padded so Postgres accepts them', () => {
  assert.equal(normalizeDate('2011'), '2011-01-01');
  assert.equal(normalizeDate('2011-05'), '2011-05-01');
  assert.equal(normalizeDate('2011-05-17'), '2011-05-17');
  assert.equal(normalizeDate('c. 1850'), null);
  const book = normalizeVolume({
    id: 'v1',
    volumeInfo: { title: 'X', publishedDate: '1938', categories: ['Fiction / Gothic'] },
  });
  assert.equal(book.publication_date, '1938-01-01');
  assert.deepEqual(book.genres.sort(), ['fiction', 'gothic']);
});

test('validation helpers', () => {
  assert.deepEqual(normalizeTags(['  Grief ', '#grief', 'Manor  Houses']), ['grief', 'manor houses']);
  assert.throws(() => normalizeTags('nope'), { status: 400 });
  assert.equal(optionalRating('4.5'), 4.5);
  assert.throws(() => optionalRating('4.3'), { status: 400 });
  assert.throws(() => optionalRating(6), { status: 400 });
  assert.equal(isDateString('2026-02-30'), false);
  assert.equal(isDateString('2026-02-28'), true);
  assert.equal(resolveToday('2020-01-01').length, 10);
});

test('goodreads custom shelves become tags, and its own three shelves do not', () => {
  assert.deepEqual(cleanShelves('dark-academia, favorites, to-read, Read'), ['dark academia', 'favorites']);
  assert.deepEqual(cleanShelves('  , ,fantasy,fantasy , FANTASY'), ['fantasy'], 'blanks and repeats are dropped');
  assert.deepEqual(cleanShelves(''), []);
  assert.equal(cleanShelves(Array.from({ length: 30 }, (_, i) => 'shelf' + i).join(',')).length, 12, 'capped');
});

test('a goodreads review is turned from html into plain text', () => {
  assert.equal(cleanReview('Loved it.<br/><br/>The ending &amp; the &quot;house&quot;.'), 'Loved it.\n\nThe ending & the "house".');
  assert.equal(cleanReview('<p>One</p><p>Two</p>'), 'One\n\nTwo');
  assert.equal(cleanReview('   '), null);
  assert.equal(cleanReview(undefined), null);
  assert.equal(cleanReview('x'.repeat(20000)).length, 10000);
});

test('a full goodreads row keeps shelves, the review and when it was added', () => {
  const item = mapGoodreadsRow({
    Title: 'Rebecca', Author: 'Daphne du Maurier', 'Exclusive Shelf': 'read', 'My Rating': '5',
    'Date Read': '2024/10/05', 'Date Added': '2024/09/01', Bookshelves: 'gothic, favorites, read',
    'My Review': 'Manderley.<br/>Always Manderley.',
  });
  assert.deepEqual(item.shelves, ['gothic', 'favorites']);
  assert.equal(item.review, 'Manderley.\nAlways Manderley.');
  assert.equal(item.dateAdded, '2024-09-01');
  assert.equal(item.finishedAt, '2024-10-05');
});

test('search words are made safe for the filter syntax, and a stray space before a # no longer keeps it', async () => {
  const { likeTerm, normalizeTag } = await import('../lib/validate.js');
  assert.equal(likeTerm('50% of "it", (really)_'), '50 of it really');
  assert.equal(likeTerm('  Manderley   house '), 'Manderley house');
  assert.equal(normalizeTag('  #Gothic  '), 'gothic');
  assert.equal(normalizeTag('# dark academia'), 'dark academia');
});
