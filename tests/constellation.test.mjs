import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchNearbyBooks, fetchSkyLayout, fetchThreadsAmong, getConstellationGraph, loadSky, purgeStoredThreads, resetSkyLayout, saveSkyLayout,
} from '../lib/constellation.js';
import { mergeThreads, pickThreads } from '../lib/folio.js';
import { cleanLayout } from '../lib/sky.js';
import { fakeSupabase } from './helpers/fake-supabase.mjs';

const U = 'user_1';
const book = (id, title, genres = []) => ({ id, title, author: `Author of ${title}`, cover_url: null, genres, pages: 300 });
const shelved = (id, title, extra = {}) => ({ user_id: U, book_id: id, status: 'read', rating: 4, started_at: null, finished_at: '2025-03-01', book: book(id, title, ['gothic']), ...extra });

function world(overrides = {}) {
  return {
    user_books: [shelved('a', 'Rebecca'), shelved('b', 'Jane Eyre'), shelved('c', 'Circe'), shelved('d', 'Dune')],
    journal_entries: [
      { user_id: U, book_id: 'a', tags: ['memory', 'manor houses'] },
      { user_id: U, book_id: 'b', tags: ['manor houses'] },
      { user_id: U, book_id: 'c', tags: ['myth'] },
    ],
    book_tags: [
      { user_id: U, book_id: 'a', tag: 'gothic' }, { user_id: U, book_id: 'b', tag: 'gothic' }, { user_id: U, book_id: 'd', tag: 'gothic' },
      { user_id: U, book_id: 'gone', tag: 'gothic' },
    ],
    book_connections: [
      { user_id: U, from_book_id: 'a', to_book_id: 'c', connection_type: 'manual', label: 'both about houses' },
      { user_id: U, from_book_id: 'a', to_book_id: 'gone', connection_type: 'manual', label: 'a book that left' },
      { user_id: U, from_book_id: 'a', to_book_id: 'b', connection_type: 'shared_tag', weight: 2 },
      { user_id: U, from_book_id: 'b', to_book_id: 'd', connection_type: 'shared_genre', weight: 1 },
    ],
    users: [{ id: U, sky_layout: { v: 1, positions: { a: [10, 20], b: [30, 40], gone: [1, 1] } } }],
    ...overrides,
  };
}

test('the sky page gets every book with the tags of the book and of its inscriptions, and only the reader’s own ribbons', async () => {
  const sb = fakeSupabase(world());
  const sky = await loadSky(sb, U);
  assert.deepEqual(sky.nodes.map((n) => n.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(sky.nodes[0].tags.sort(), ['gothic', 'manor houses', 'memory']);
  assert.deepEqual(sky.nodes[3].tags, ['gothic'], 'a tag on a book that is not in the library is not counted for it');
  assert.deepEqual(sky.manual.map((m) => [m.source, m.target, m.label]), [['a', 'c', 'both about houses']], 'a ribbon to a book that left is dropped, and stored tag threads are not ribbons');
  assert.equal(sky.nodes[0].coverUrl, null);
  assert.equal(sky.topTags[0].tag, 'gothic');
  assert.equal(sky.topTags[0].count, 3);
});

test('a library with no books is an empty sky', async () => {
  const sky = await loadSky(fakeSupabase(world({ user_books: [] })), U);
  assert.deepEqual(sky, { nodes: [], manual: [], topTags: [] });
});

test('the saved places come back only for books still in the library, and the page is sent no stored tag threads', async () => {
  const graph = await getConstellationGraph(fakeSupabase(world()), U);
  assert.deepEqual(graph.layout, { a: [10, 20], b: [30, 40] });
  assert.equal('edges' in graph, false);
});

test('without migration 006 the sky still loads, with no saved places; without migration 003 there are just no quick tags', async () => {
  const noLayout = await getConstellationGraph(fakeSupabase(world(), { missingColumns: { users: ['sky_layout'] } }), U);
  assert.equal(noLayout.layout, null);
  assert.equal(noLayout.nodes.length, 4);

  const noQuickTags = await getConstellationGraph(fakeSupabase(world(), { missingTables: ['book_tags'] }), U);
  assert.deepEqual(noQuickTags.nodes[0].tags.sort(), ['manor houses', 'memory']);

  assert.equal(await fetchSkyLayout(fakeSupabase(world({ users: [] })), U), null, 'a reader who has saved nothing');
});

test('places are saved, replaced and forgotten', async () => {
  const sb = fakeSupabase(world());
  await saveSkyLayout(sb, U, { a: [1, 2] });
  assert.deepEqual(sb.tables.users[0].sky_layout.positions, { a: [1, 2] });
  assert.equal(sb.tables.users[0].sky_layout.v, 1);
  await resetSkyLayout(sb, U);
  assert.equal(sb.tables.users[0].sky_layout, null);

  const old = fakeSupabase(world(), { missingColumns: { users: ['sky_layout'] } });
  await assert.rejects(() => saveSkyLayout(old, U, { a: [1, 2] }), (e) => e.code === '42703');
});

test('threads an older version stored for shared tags and genres are cleared away, ribbons are kept', async () => {
  const sb = fakeSupabase(world());
  await purgeStoredThreads(sb, U);
  assert.deepEqual(sb.tables.book_connections.map((c) => c.connection_type), ['manual', 'manual']);
  const before = sb.log.length;
  await purgeStoredThreads(sb, U);
  assert.equal(sb.log.filter((l) => l.op === 'delete').length, 1, 'nothing left to delete the second time');
  assert.ok(sb.log.length > before);
  // A failure here must never break the page that asked.
  await purgeStoredThreads(fakeSupabase(world(), { missingTables: ['book_connections'] }), U);
});

test('the books nearest to a book come from its tags, rare ones counting more, and only books still in the library', async () => {
  const sb = fakeSupabase(world({
    book_tags: [
      { user_id: U, book_id: 'a', tag: 'gothic' }, { user_id: U, book_id: 'b', tag: 'gothic' }, { user_id: U, book_id: 'd', tag: 'gothic' },
      { user_id: U, book_id: 'gone', tag: 'gothic' }, { user_id: U, book_id: 'gone', tag: 'manor houses' },
    ],
  }));
  const near = await fetchNearbyBooks(sb, U, 'a', ['gothic', 'manor houses', 'memory']);
  assert.deepEqual(near.map((n) => n.id), ['b', 'd'], 'Jane Eyre shares two tags, Dune one; the book that left is not offered');
  assert.deepEqual(near[0].shared.sort(), ['gothic', 'manor houses']);
  assert.equal(near[0].title, 'Jane Eyre');
  assert.deepEqual(await fetchNearbyBooks(sb, U, 'a', []), []);
  assert.equal((await fetchNearbyBooks(sb, U, 'a', ['gothic', 'manor houses'], 1)).length, 1);
  assert.deepEqual(await fetchNearbyBooks(fakeSupabase(world(), { missingTables: ['book_tags'] }), U, 'a', ['manor houses']).then((r) => r.map((x) => x.id)), ['b']);
});

test('the threads among the books on the home sky are the ribbons and the ones their tags make', async () => {
  const sb = fakeSupabase(world());
  const edges = await fetchThreadsAmong(sb, U, [{ id: 'a', genres: ['gothic'] }, { id: 'b', genres: ['gothic'] }, { id: 'c', genres: ['myth'] }]);
  const kinds = Object.fromEntries(edges.map((e) => [`${e.source}-${e.target}`, e.type]));
  assert.equal(kinds['a-c'], 'manual');
  assert.equal(kinds['a-b'], 'shared_tag');
  assert.deepEqual(await fetchThreadsAmong(sb, U, [{ id: 'a' }]), []);
});

test('on a book’s page the reader’s ribbons come first, then the books it shares tags with, once each', () => {
  const ribbons = pickThreads([{ connection_type: 'manual', label: 'houses', weight: 1, from_book_id: 'a', to_book_id: 'c', from_book: { id: 'a', title: 'Rebecca' }, to_book: { id: 'c', title: 'Circe' } }], 'a');
  const merged = mergeThreads(ribbons, [{ id: 'c', title: 'Circe', shared: ['myth'] }, { id: 'b', title: 'Jane Eyre', shared: ['gothic', 'manor houses'] }]);
  assert.deepEqual(merged.map((t) => [t.id, t.type, t.label]), [['c', 'manual', 'houses'], ['b', 'shared_tag', 'gothic, manor houses']]);
  assert.equal(mergeThreads([], Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, title: 't', shared: ['t'] }))).length, 8);
});

test('a saved layout is checked before it is kept: real ids, two whole-ish numbers each, not absurdly far, not too many', () => {
  const ok = (id) => /^[a-z]$/.test(id);
  assert.deepEqual(cleanLayout({ a: [1.4, -2.6], b: [0, 0] }, ok), { a: [1, -3], b: [0, 0] });
  assert.equal(cleanLayout({ A: [1, 2] }, ok), null, 'an id that is not one');
  assert.equal(cleanLayout({ a: [1] }, ok), null);
  assert.equal(cleanLayout({ a: ['1', 2] }, ok), null);
  assert.equal(cleanLayout({ a: [NaN, 2] }, ok), null);
  assert.equal(cleanLayout({ a: [1e9, 2] }, ok), null);
  assert.equal(cleanLayout([['a', [1, 2]]], ok), null);
  assert.equal(cleanLayout(null, ok), null);
  assert.equal(cleanLayout(Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`k${i}`, [0, 0]])), () => true), null);
  assert.deepEqual(cleanLayout({}, ok), {});
});
