// @ts-check
/**
 * Where each star goes. A force simulation (d3-force) pulls joined books together and
 * pushes every book apart. It runs in a Web Worker (see lib/use-sky-layout.js) so a big
 * library does not freeze the page, and it is deterministic: the same books always land
 * in the same places.
 *
 * Books that already have a place (kept from an earlier visit) stay exactly where they
 * were; only new books are settled, near the books they are joined to. That is why the
 * sky does not rearrange itself every time a book is added.
 */

import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import { hashOf, radiusOf, seeded } from './sky.js';

/** @typedef {Record<string, [number, number]>} Positions */

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** How many ticks a fresh layout of `n` books is run for. */
const freshTicks = (/** @type {number} */ n) => (n <= 150 ? 400 : n <= 400 ? 300 : n <= 800 ? 240 : 200);

/**
 * @param {object} input
 * @param {import('./sky.js').SkyNode[]} input.nodes
 * @param {import('./sky.js').SkyEdge[]} input.edges
 * @param {Positions} [input.saved] places kept from before; books in it do not move
 * @param {(positions: Positions) => void} [input.onProgress] called now and then with the places so far
 * @returns {{ positions: Positions, placed: string[] }} every book's place, and which books were placed this time
 */
export function layoutSky({ nodes, edges, saved = {}, onProgress }) {
  const n = nodes.length;
  if (n === 0) return { positions: {}, placed: [] };

  const known = nodes.filter((node) => saved[node.id]);
  const fresh = nodes.filter((node) => !saved[node.id]);
  const placed = fresh.map((node) => node.id);

  // Nothing new: everyone keeps their place.
  if (fresh.length === 0) {
    /** @type {Positions} */
    const kept = {};
    for (const node of nodes) kept[node.id] = saved[node.id];
    return { positions: kept, placed: [] };
  }

  const scale = Math.max(1100, Math.sqrt(n) * 320);
  const random = seeded(hashOf(`sky:${n}`));
  const neighbours = new Map(nodes.map((node) => [node.id, /** @type {string[]} */ ([])]));
  for (const edge of edges) {
    neighbours.get(edge.source)?.push(edge.target);
    neighbours.get(edge.target)?.push(edge.source);
  }

  // A fresh book starts beside the books it is joined to that have a place; with none, on a wide spiral.
  const order = [...fresh].sort((a, b) => (a.id < b.id ? -1 : 1));
  const spacing = scale / Math.sqrt(n) / 2.4;
  const items = nodes.map((node) => {
    const item = /** @type {{ id: string, tags: string[], rating?: number | string | null, x: number, y: number, fx?: number, fy?: number }} */ ({ ...node, x: 0, y: 0 });
    const place = saved[node.id];
    if (place) {
      item.x = place[0];
      item.y = place[1];
      item.fx = place[0];
      item.fy = place[1];
      return item;
    }
    const anchors = (neighbours.get(node.id) ?? []).map((id) => saved[id]).filter(Boolean);
    if (anchors.length > 0) {
      const angle = random() * Math.PI * 2;
      item.x = anchors.reduce((s, p) => s + p[0], 0) / anchors.length + Math.cos(angle) * 90;
      item.y = anchors.reduce((s, p) => s + p[1], 0) / anchors.length + Math.sin(angle) * 90;
    } else {
      const at = order.indexOf(node);
      const radius = Math.sqrt(at + 0.5) * spacing * (known.length ? 1.6 : 1);
      item.x = Math.cos(at * GOLDEN) * radius;
      item.y = Math.sin(at * GOLDEN) * radius;
    }
    return item;
  });

  const links = edges
    .filter((e) => neighbours.has(e.source) && neighbours.has(e.target))
    .map((e) => ({ source: e.source, target: e.target, weight: e.weight }));

  // (d3-force's accessors return either the force or the accessor, which the editor cannot tell apart.)
  const link = /** @type {any} */ (forceLink(links));
  link.id((/** @type {any} */ d) => d.id).distance((/** @type {any} */ d) => 210 / (1 + Math.min(d.weight, 3) * 0.3)).strength(0.28);

  const sim = forceSimulation(items)
    .randomSource(random)
    .force('link', link)
    .force('charge', forceManyBody().strength(n > 400 ? -520 : -900).theta(0.9).distanceMax(950))
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.07))
    .force('collide', forceCollide((/** @type {any} */ d) => radiusOf(d) + 42))
    .stop();

  const ticks = known.length ? Math.min(260, 90 + fresh.length * 8) : freshTicks(n);
  const report = Math.ceil(ticks / 5);
  /** @param {boolean} recentre */
  const snapshot = (recentre) => {
    /** @type {Positions} */
    const out = {};
    let cx = 0;
    let cy = 0;
    if (recentre) {
      cx = items.reduce((s, d) => s + d.x, 0) / items.length;
      cy = items.reduce((s, d) => s + d.y, 0) / items.length;
    }
    for (const d of items) out[d.id] = [Math.round(d.x - cx), Math.round(d.y - cy)];
    return out;
  };

  for (let t = 1; t <= ticks; t++) {
    sim.tick();
    if (onProgress && t % report === 0 && t < ticks) onProgress(snapshot(known.length === 0));
  }

  return { positions: snapshot(known.length === 0), placed };
}
