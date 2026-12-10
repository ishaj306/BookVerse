import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allThreads, boundsOf, centreOn, deriveEdges, fitCamera, hashOf, nearestBooks, neighbourInDirection, pairKey, radiusOf, screenToWorld,
  searchSky, seeded, themeLabels, worldToScreen, zoomAt, MAX_ZOOM, MIN_ZOOM,
} from '../lib/sky.js';

const book = (id, tags, genres = [], extra = {}) => ({ id, tags, genres, ...extra });

test('a small library is joined up in full: every pair that shares a tag has a thread', () => {
  const nodes = [book('a', ['grief', 'myth']), book('b', ['grief', 'myth']), book('c', ['grief']), book('d', ['solo'])];
  const edges = deriveEdges(nodes);
  const pairs = edges.map((e) => pairKey(e.source, e.target)).sort();
  assert.deepEqual(pairs, [pairKey('a', 'b'), pairKey('a', 'c'), pairKey('b', 'c')].sort());
  const ab = edges.find((e) => pairKey(e.source, e.target) === pairKey('a', 'b'));
  assert.equal(ab.weight, 2);
  assert.equal(ab.type, 'shared_tag');
});

test('a tag held by a hundred books makes a few threads per book, not a thread between every pair', () => {
  const nodes = Array.from({ length: 100 }, (_, i) => book(`b${String(i).padStart(3, '0')}`, ['gothic']));
  const edges = deriveEdges(nodes);
  assert.ok(edges.length <= 100 * 3, `got ${edges.length} threads`);
  assert.ok(edges.length >= 100, 'but every book is joined to something');
  const joined = new Set(edges.flatMap((e) => [e.source, e.target]));
  assert.equal(joined.size, 100);
});

test('threads follow the rarer tag: a book prefers the book that shares a rare tag over one that shares a common tag', () => {
  const common = Array.from({ length: 30 }, (_, i) => book(`c${String(i).padStart(2, '0')}`, ['love']));
  const nodes = [book('me', ['love', 'lighthouses']), book('twin', ['lighthouses']), ...common];
  const edges = deriveEdges(nodes, { neighbours: 1 });
  const mine = edges.filter((e) => e.source === 'me' || e.target === 'me');
  assert.ok(mine.some((e) => e.source === 'twin' || e.target === 'twin'), 'the lighthouse book is the one it reaches for');
});

test('genres join books that share no tag, more weakly, and a genre held by most of the library joins nothing', () => {
  const nodes = [
    book('a', [], ['gothic', 'fiction']), book('b', [], ['gothic', 'fiction']),
    book('c', [], ['fiction']), book('d', [], ['fiction']), book('e', [], ['fiction']), book('f', [], ['fiction']), book('g', [], ['fiction']), book('h', [], ['fiction']),
  ];
  const edges = deriveEdges(nodes, { neighbours: 2 });
  assert.ok(edges.length > 0);
  assert.ok(edges.every((e) => e.type === 'shared_genre'));
  const ab = edges.find((e) => pairKey(e.source, e.target) === pairKey('a', 'b'));
  assert.equal(ab.weight, 0.5, 'only the gothic genre counts; fiction is on most of the library');
  assert.ok(edges.every((e) => e.weight <= 0.5));
});

test('a book that shares a tag as well as a genre is joined as a tag thread, tags counting double', () => {
  const nodes = [book('a', ['grief'], ['myth']), book('b', ['grief'], ['myth']), book('c', [], ['myth'])];
  const edges = deriveEdges(nodes);
  const ab = edges.find((e) => pairKey(e.source, e.target) === pairKey('a', 'b'));
  assert.equal(ab.type, 'shared_tag');
  assert.equal(ab.weight, 1.5);
});

test('deriving threads is deterministic and cheap for a thousand books', () => {
  const rand = seeded(5);
  const tags = Array.from({ length: 40 }, (_, i) => `tag${i}`);
  const nodes = Array.from({ length: 1000 }, (_, i) => book(`b${i}`, [tags[Math.floor(rand() * 40)], tags[Math.floor(rand() * 40)], tags[Math.floor(rand() * 5)]], ['fiction']));
  const started = performance.now();
  const edges = deriveEdges(nodes);
  const took = performance.now() - started;
  assert.deepEqual(deriveEdges(nodes), edges);
  assert.ok(edges.length <= 3000, `${edges.length} threads`);
  assert.ok(edges.length > 900);
  assert.ok(took < 800, `took ${Math.round(took)} ms`);
});

test('a thread the reader drew themselves hides the derived thread between the same pair', () => {
  const manual = [{ source: 'b', target: 'a', type: 'manual', weight: 1, label: 'both about houses' }];
  const derived = [{ source: 'a', target: 'b', type: 'shared_tag', weight: 2 }, { source: 'a', target: 'c', type: 'shared_tag', weight: 1 }];
  const all = allThreads(manual, derived);
  assert.deepEqual(all.map((e) => e.type), ['manual', 'shared_tag']);
  assert.equal(all[1].target, 'c');
});

test('the nearest books to one book come back best first, rare tags counting for more', () => {
  const held = new Map([['love', 40], ['lighthouses', 2], ['sea', 5]]);
  const found = nearestBooks(
    ['love', 'lighthouses', 'sea'],
    [{ id: 'x', tags: ['love'] }, { id: 'y', tags: ['lighthouses'] }, { id: 'z', tags: ['sea', 'love'] }, { id: 'none', tags: ['other'] }],
    held, 100
  );
  assert.deepEqual(found.map((f) => f.id), ['z', 'y', 'x'], 'two shared tags, one of them rare, beat one very rare tag');
  assert.deepEqual(found[0].shared.sort(), ['love', 'sea']);
  assert.equal(nearestBooks(['love'], [{ id: 'a', tags: ['love'] }, { id: 'b', tags: ['love'] }], held, 100, 1).length, 1);
});

test('stars are bigger for a loved book, and a little bigger for a well-tagged one', () => {
  assert.ok(radiusOf({ id: 'a', tags: [], rating: 5 }) > radiusOf({ id: 'b', tags: [], rating: 3 }));
  assert.ok(radiusOf({ id: 'a', tags: ['x', 'y'], rating: null }) > radiusOf({ id: 'b', tags: [], rating: null }));
  assert.equal(radiusOf({ id: 'a', tags: new Array(9).fill('t'), rating: null }), radiusOf({ id: 'b', tags: new Array(4).fill('t'), rating: null }));
});

test('the camera fits the stars into the stage, and never zooms in past a comfortable size', () => {
  const bounds = boundsOf([{ x: 0, y: 0, r: 20 }, { x: 1000, y: 500, r: 20 }]);
  const cam = fitCamera({ w: 800, h: 600 }, bounds);
  const topLeft = worldToScreen(cam, bounds.minX, bounds.minY);
  const bottomRight = worldToScreen(cam, bounds.maxX, bounds.maxY);
  assert.ok(topLeft.x >= 0 && bottomRight.x <= 800);
  assert.ok(topLeft.y >= 130 - 1 && bottomRight.y <= 600 - 90 + 1, 'room is left above and below for the controls');
  const one = fitCamera({ w: 800, h: 600 }, boundsOf([{ x: 0, y: 0, r: 10 }]));
  assert.equal(one.k, 1.5);
  assert.deepEqual(fitCamera({ w: 0, h: 0 }, bounds), { x: 0, y: 0, k: 1 });
  assert.deepEqual(fitCamera({ w: 800, h: 600 }, null), { x: 0, y: 0, k: 1 });
  assert.equal(boundsOf([]), null);
});

test('a sky of a thousand books fits too: the zoom can go far enough out', () => {
  const bounds = boundsOf([{ x: -9000, y: -6000, r: 20 }, { x: 9000, y: 6000, r: 20 }]);
  const cam = fitCamera({ w: 1000, h: 700 }, bounds);
  assert.ok(cam.k < 0.1 && cam.k >= MIN_ZOOM);
});

test('zooming keeps the point under the pointer still, within limits', () => {
  const cam = { x: 40, y: 10, k: 1 };
  const world = screenToWorld(cam, 300, 200);
  const zoomed = zoomAt(cam, 300, 200, 2);
  const after = worldToScreen(zoomed, world.x, world.y);
  assert.ok(Math.abs(after.x - 300) < 1e-9 && Math.abs(after.y - 200) < 1e-9);
  assert.equal(zoomAt(cam, 0, 0, 1000).k, MAX_ZOOM);
  assert.equal(zoomAt(cam, 0, 0, 1e-9).k, MIN_ZOOM);
  const centred = centreOn({ w: 800, h: 600 }, { x: 100, y: 50 }, 2);
  assert.deepEqual(worldToScreen(centred, 100, 50), { x: 400, y: 300 });
});

test('an arrow key moves to the nearest star that way, and not to one behind', () => {
  const stars = [
    { id: 'me', x: 0, y: 0 }, { id: 'east', x: 100, y: 5 }, { id: 'far-east', x: 400, y: 0 },
    { id: 'north-east', x: 70, y: -90 }, { id: 'west', x: -120, y: 0 }, { id: 'south', x: 10, y: 150 },
  ];
  assert.equal(neighbourInDirection(stars, 'me', 'right'), 'east');
  assert.equal(neighbourInDirection(stars, 'me', 'left'), 'west');
  assert.equal(neighbourInDirection(stars, 'me', 'down'), 'south');
  assert.equal(neighbourInDirection(stars, 'me', 'up'), 'north-east');
  assert.equal(neighbourInDirection(stars, 'west', 'left'), null, 'nothing further that way');
  assert.equal(neighbourInDirection(stars, null, 'right'), 'me', 'with no star chosen yet, the first one');
  assert.equal(neighbourInDirection([], null, 'right'), null);
});

test('themes are named where their books sit together, and the ones spread over the whole sky are left out', () => {
  const nodes = [
    ...Array.from({ length: 5 }, (_, i) => book(`g${i}`, ['gothic'])),
    ...Array.from({ length: 5 }, (_, i) => book(`m${i}`, ['myth'])),
    ...Array.from({ length: 4 }, (_, i) => book(`s${i}`, ['scattered'])),
    ...Array.from({ length: 6 }, (_, i) => book(`x${i}`, [])),
  ];
  const positions = {};
  nodes.forEach((n, i) => { positions[n.id] = [i < 5 ? i * 10 : i < 10 ? 2000 + i * 10 : i < 14 ? [0, 2000, 0, 2000][i - 10] : 1000, i < 5 ? 0 : i < 10 ? 1500 : i < 14 ? [0, 0, 1500, 1500][i - 10] : 700]; });
  const labels = themeLabels(nodes, positions);
  assert.deepEqual(labels.map((l) => l.tag).sort(), ['gothic', 'myth']);
  const gothic = labels.find((l) => l.tag === 'gothic');
  assert.equal(gothic.count, 5);
  assert.equal(gothic.x, 20);
  assert.deepEqual(themeLabels([], {}), []);
});

test('searching the sky finds books by title or author and tags by name, ignoring accents', () => {
  const nodes = [
    book('1', ['gothic'], [], { title: 'Wuthering Heights', author: 'Emily Brontë' }),
    book('2', ['gothic', 'manor houses'], [], { title: 'Rebecca', author: 'Daphne du Maurier' }),
    book('3', ['myth'], [], { title: 'Circe', author: 'Madeline Miller' }),
  ];
  assert.deepEqual(searchSky(nodes, 'bronte').books.map((b) => b.id), ['1']);
  assert.deepEqual(searchSky(nodes, 'EMILY heights').books.map((b) => b.id), ['1']);
  assert.deepEqual(searchSky(nodes, 'goth').tags, [{ tag: 'gothic', count: 2 }]);
  assert.deepEqual(searchSky(nodes, 'manor').tags.map((t) => t.tag), ['manor houses']);
  assert.deepEqual(searchSky(nodes, '  '), { books: [], tags: [] });
  assert.deepEqual(searchSky(nodes, 'zzz'), { books: [], tags: [] });
  assert.equal(searchSky(nodes, 'e', 2).books.length, 2);
});

test('a seeded random source repeats itself, and different text hashes differently', () => {
  const a = seeded(9);
  const b = seeded(9);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.ok(a() >= 0 && a() < 1);
  assert.notEqual(hashOf('Rebecca'), hashOf('Circe'));
  assert.equal(hashOf('x'), hashOf('x'));
});
