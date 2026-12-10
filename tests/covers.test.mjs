import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCoverUrl, coverImage, coverUrlAt, googleCoverAt } from '../lib/covers.js';
import { normalizeVolume } from '../lib/google-books.js';
import { toRoman } from '../lib/roman.js';

const GOOGLE = 'http://books.google.com/books/content?id=abc123&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api';

test('google thumbnails lose the baked-in page curl and go https', () => {
  const url = cleanCoverUrl(GOOGLE);
  assert.ok(url.startsWith('https://books.google.com/'));
  assert.ok(!url.includes('edge=curl'));
  assert.ok(url.includes('id=abc123'));
  assert.equal(cleanCoverUrl(null), null);
  assert.equal(cleanCoverUrl('not a url'), null);
});

test('the same google cover can be asked for at a larger zoom', () => {
  assert.ok(googleCoverAt(GOOGLE, 3).includes('zoom=3'));
  assert.ok(!googleCoverAt(GOOGLE, 3).includes('edge'));
  // Anything that is not a Google cover is left alone.
  assert.equal(googleCoverAt('https://example.com/x.jpg', 3), 'https://example.com/x.jpg');
});

test('coverImage offers three google sizes and picks a sensible default', () => {
  const small = coverImage(GOOGLE, 100);
  assert.match(small.srcSet, /zoom=1[^,\s]* 128w/);
  assert.match(small.srcSet, /zoom=2[^,\s]* 300w/);
  assert.match(small.srcSet, /zoom=3[^,\s]* 575w/);
  assert.ok(!small.srcSet.includes('edge'));
  assert.equal(small.sizes, '100px');
  assert.ok(small.src.includes('zoom=1'));

  const big = coverImage(GOOGLE, 256);
  assert.ok(big.src.includes('zoom=2'));
});

test('open library covers get a small and a large size; unknown hosts pass through', () => {
  const ol = coverImage('https://covers.openlibrary.org/b/id/123-L.jpg', 80);
  assert.match(ol.srcSet, /123-M\.jpg 180w/);
  assert.match(ol.srcSet, /123-L\.jpg 500w/);
  assert.ok(ol.src.endsWith('-M.jpg'));
  assert.deepEqual(coverImage('https://example.com/c.jpg', 80), { src: 'https://example.com/c.jpg' });
  assert.equal(coverImage(null), null);
});

test('coverUrlAt picks the smallest google zoom that stays sharp', () => {
  assert.ok(coverUrlAt(GOOGLE, 60).includes('zoom=1'));
  assert.ok(coverUrlAt(GOOGLE, 150).includes('zoom=2'));
  assert.ok(coverUrlAt(GOOGLE, 400).includes('zoom=3'));
});

test('newly cached books store a clean cover url', () => {
  const book = normalizeVolume({
    id: 'v9',
    volumeInfo: { title: 'X', imageLinks: { thumbnail: GOOGLE } },
  });
  assert.ok(!book.cover_url.includes('edge=curl'));
  assert.ok(book.cover_url.startsWith('https://'));
});

test('roman numerals for the footer year', () => {
  assert.equal(toRoman(2026), 'MMXXVI');
  assert.equal(toRoman(2049), 'MMXLIX');
  assert.equal(toRoman(4), 'IV');
});
