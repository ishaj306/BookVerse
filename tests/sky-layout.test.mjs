import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutSky } from '../lib/sky-layout.js';
import { deriveEdges, radiusOf, seeded } from '../lib/sky.js';

const makeBooks = (count, seed = 3, tagCount = 12) => {
  const rand = seeded(seed);
  return Array.from({ length: count }, (_, i) => ({
    id: `b${String(i).padStart(4, '0')}`,
    tags: [`t${Math.floor(rand() * tagCount)}`, `t${Math.floor(rand() * tagCount)}`],
    genres: ['fiction'],
    rating: [3, 4, 5, null][Math.floor(rand() * 4)],
  }));
};

test('a fresh layout places every book, and is the same every time', () => {
  const nodes = makeBooks(60);
  const edges = deriveEdges(nodes);
  const first = layoutSky({ nodes, edges });
  const second = layoutSky({ nodes, edges });
  assert.deepEqual(Object.keys(first.positions).sort(), nodes.map((n) => n.id).sort());
  assert.deepEqual(first.positions, second.positions);
  assert.deepEqual(first.placed.sort(), nodes.map((n) => n.id).sort());
  for (const [x, y] of Object.values(first.positions)) assert.ok(Number.isFinite(x) && Number.isFinite(y));
});

test('stars do not sit on top of each other', () => {
  const nodes = makeBooks(80);
  const { positions } = layoutSky({ nodes, edges: deriveEdges(nodes) });
  let worst = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = positions[nodes[i].id];
      const b = positions[nodes[j].id];
      const gap = Math.hypot(a[0] - b[0], a[1] - b[1]) - (radiusOf(nodes[i]) + radiusOf(nodes[j]));
      worst = Math.min(worst, gap);
    }
  }
  assert.ok(worst > 0, `two stars overlap by ${Math.round(-worst)} px`);
});

test('joined books end up nearer each other than books that are not joined', () => {
  const nodes = makeBooks(120, 4, 6);
  const edges = deriveEdges(nodes);
  const { positions } = layoutSky({ nodes, edges });
  const dist = (a, b) => Math.hypot(positions[a][0] - positions[b][0], positions[a][1] - positions[b][1]);
  const joined = edges.reduce((s, e) => s + dist(e.source, e.target), 0) / edges.length;
  let all = 0;
  let count = 0;
  for (let i = 0; i < nodes.length; i += 3) for (let j = i + 1; j < nodes.length; j += 5) { all += dist(nodes[i].id, nodes[j].id); count++; }
  assert.ok(joined < (all / count) * 0.6, `joined ${Math.round(joined)} px apart, anyone ${Math.round(all / count)} px`);
});

test('books that already have a place stay exactly there; new books are settled beside the books they are joined to', () => {
  const nodes = makeBooks(50);
  const { positions: saved } = layoutSky({ nodes, edges: deriveEdges(nodes) });

  const more = [...nodes, ...['n1', 'n2', 'n3'].map((id, i) => ({ id, tags: [nodes[i].tags[0]], genres: ['fiction'], rating: 4 }))];
  const result = layoutSky({ nodes: more, edges: deriveEdges(more), saved });

  for (const node of nodes) assert.deepEqual(result.positions[node.id], saved[node.id], `${node.id} did not move`);
  assert.deepEqual(result.placed.sort(), ['n1', 'n2', 'n3']);
  for (const id of ['n1', 'n2', 'n3']) {
    const neighbours = deriveEdges(more).filter((e) => e.source === id || e.target === id).map((e) => (e.source === id ? e.target : e.source));
    assert.ok(neighbours.length > 0);
    const [x, y] = result.positions[id];
    const nearest = Math.min(...neighbours.map((other) => Math.hypot(result.positions[other][0] - x, result.positions[other][1] - y)));
    assert.ok(nearest < 600, `${id} landed ${Math.round(nearest)} px from its nearest thread`);
  }
});

test('nothing new means nothing is computed, and books that left the library are forgotten', () => {
  const nodes = makeBooks(20);
  const { positions: saved } = layoutSky({ nodes, edges: deriveEdges(nodes) });
  const fewer = nodes.slice(0, 15);
  const result = layoutSky({ nodes: fewer, edges: deriveEdges(fewer), saved: { ...saved, gone: [5, 5] } });
  assert.deepEqual(result.placed, []);
  assert.deepEqual(Object.keys(result.positions).sort(), fewer.map((n) => n.id).sort());
  assert.deepEqual(result.positions[fewer[0].id], saved[fewer[0].id]);
  assert.deepEqual(layoutSky({ nodes: [], edges: [] }), { positions: {}, placed: [] });
});

test('progress is reported along the way, and the last answer is the full layout', () => {
  const nodes = makeBooks(40);
  const seen = [];
  const result = layoutSky({ nodes, edges: deriveEdges(nodes), onProgress: (p) => seen.push(Object.keys(p).length) });
  assert.ok(seen.length >= 2);
  assert.ok(seen.every((count) => count === 40));
  assert.equal(Object.keys(result.positions).length, 40);
});

test('a lone book and a pair with no threads still get places', () => {
  const lone = layoutSky({ nodes: [{ id: 'a', tags: [] }], edges: [] });
  assert.deepEqual(Object.keys(lone.positions), ['a']);
  const pair = layoutSky({ nodes: [{ id: 'a', tags: [] }, { id: 'b', tags: [] }], edges: [] });
  assert.notDeepEqual(pair.positions.a, pair.positions.b);
});

test('a thousand books are laid out in a few seconds', () => {
  const nodes = makeBooks(1000, 9, 40);
  const edges = deriveEdges(nodes);
  const started = performance.now();
  const { positions } = layoutSky({ nodes, edges });
  const took = performance.now() - started;
  assert.equal(Object.keys(positions).length, 1000);
  const xs = Object.values(positions).map((p) => p[0]);
  const spread = Math.max(...xs) - Math.min(...xs);
  assert.ok(spread > 2000 && spread < 40000, `spread ${spread}`);
  console.log(`      (1,000 books: ${Math.round(took)} ms, ${edges.length} threads, spread ${spread} px)`);
  assert.ok(took < 15000, `took ${Math.round(took)} ms`);
});
