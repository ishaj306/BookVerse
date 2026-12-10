// @ts-check
/**
 * The constellation, in pure functions: which books are joined by threads, how big
 * a star is, where the camera looks, and which star an arrow key moves to. Nothing
 * here touches the network or the page, so the same code runs on the server, in the
 * layout worker and in the browser, and can be tested on its own.
 */

import { plain } from './search-rank.js';

/**
 * @typedef {object} SkyNode
 * @property {string} id
 * @property {string[]} tags
 * @property {string[]} [genres]
 * @property {number | string | null} [rating]
 * @property {string} [title]
 * @property {string | null} [author]
 */

/**
 * @typedef {object} SkyEdge
 * @property {string} source
 * @property {string} target
 * @property {'manual' | 'shared_tag' | 'shared_genre'} type
 * @property {number} weight how much the two share (tags count 1, genres 0.5)
 * @property {string | null} [label]
 */

/** Two books' thread, the same whichever end is named first. */
export const pairKey = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A small deterministic random source (mulberry32), so a layout comes out the same every time. */
export function seeded(/** @type {number} */ seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable number for any text. */
export function hashOf(/** @type {string} */ text) {
  let h = 7;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** How big a star is: a better-loved, better-tagged book shines more. */
export function radiusOf(/** @type {SkyNode} */ node) {
  return 13 + (node.rating ? Number(node.rating) * 3.2 : 5) + Math.min(node.tags.length, 4);
}

// ---------------------------------------------------------------------------
// threads
// ---------------------------------------------------------------------------

/** What a label shared by `df` of `n` books is worth: a rare tag says more than a common one. */
const worth = (/** @type {number} */ df, /** @type {number} */ n) => Math.log(1 + n / df);

/**
 * Which books the members of each label are, as indexes into `nodes`.
 *
 * @param {SkyNode[]} nodes
 * @param {(node: SkyNode) => string[] | undefined} labelsOf
 * @param {(size: number) => boolean} [ignore] labels held by this many books say nothing
 */
function postings(nodes, labelsOf, ignore) {
  /** @type {Map<string, number[]>} */
  const out = new Map();
  nodes.forEach((node, i) => {
    for (const label of new Set(labelsOf(node) ?? [])) {
      const list = out.get(label);
      if (list) list.push(i);
      else out.set(label, [i]);
    }
  });
  for (const [label, list] of out) if (list.length < 2 || ignore?.(list.length)) out.delete(label);
  return out;
}

/**
 * The threads between books: each book is joined to the few it shares the most with.
 * Rare tags weigh more than common ones, and a genre (weaker than a tag) only helps
 * to join books that share no tag. Nothing is stored: a tag held by a hundred books
 * makes at most a few threads per book, not a thread between every pair of them.
 *
 * @param {SkyNode[]} nodes
 * @param {{ neighbours?: number, window?: number }} [options]
 *        `neighbours`: threads each book reaches out with (a small library is joined up in full);
 *        `window`: how many fellow members of a huge label one book looks at
 * @returns {SkyEdge[]}
 */
export function deriveEdges(nodes, { neighbours, window = 200 } = {}) {
  const n = nodes.length;
  if (n < 2) return [];
  const reach = neighbours ?? (n <= 14 ? n - 1 : 3);

  const byTag = postings(nodes, (node) => node.tags);
  // A genre held by most of the library joins everything to everything.
  const byGenre = postings(nodes, (node) => node.genres, (size) => n >= 6 && size / n > 0.5);

  // Where each book stands in a label that is too big to look through whole.
  /** @param {Map<string, number[]>} maps */
  const placesIn = (maps) => {
    /** @type {Map<string, Map<number, number>>} */
    const out = new Map();
    for (const [label, list] of maps) if (list.length > window) out.set(label, new Map(list.map((index, at) => [index, at])));
    return out;
  };
  const tagPlaces = placesIn(byTag);
  const genrePlaces = placesIn(byGenre);

  /** @type {Map<string, { a: number, b: number, tags: number, genres: number }>} */
  const picked = new Map();

  for (let i = 0; i < n; i++) {
    /** @type {Map<number, { score: number, tags: number, genres: number }>} */
    const seen = new Map();

    /** @param {Map<string, number[]>} maps @param {Map<string, Map<number, number>>} places @param {SkyNode['tags'] | undefined} labels @param {boolean} isTag */
    const gather = (maps, places, labels, isTag) => {
      for (const label of new Set(labels ?? [])) {
        const list = maps.get(label);
        if (!list) continue;
        const value = worth(list.length, n) * (isTag ? 1 : 0.35);
        const at = places.get(label)?.get(i);
        const candidates = at === undefined
          ? list
          : Array.from({ length: window }, (_, step) => list[(at + (step % 2 ? -1 : 1) * Math.ceil((step + 1) / 2) + list.length * window) % list.length]);
        for (const j of candidates) {
          if (j === i) continue;
          const entry = seen.get(j) ?? { score: 0, tags: 0, genres: 0 };
          entry.score += value;
          if (isTag) entry.tags++;
          else entry.genres++;
          seen.set(j, entry);
        }
      }
    };
    gather(byTag, tagPlaces, nodes[i].tags, true);
    gather(byGenre, genrePlaces, nodes[i].genres, false);

    // The few best, found without sorting every candidate.
    /** @type {[number, { score: number, tags: number, genres: number }][]} */
    const best = [];
    for (const entry of seen) {
      let at = best.length;
      while (at > 0 && (best[at - 1][1].score < entry[1].score || (best[at - 1][1].score === entry[1].score && best[at - 1][0] > entry[0]))) at--;
      if (at < reach) {
        best.splice(at, 0, entry);
        if (best.length > reach) best.pop();
      }
    }
    for (const [j, found] of best) {
      const key = pairKey(nodes[i].id, nodes[j].id);
      if (!picked.has(key)) picked.set(key, { a: Math.min(i, j), b: Math.max(i, j), tags: found.tags, genres: found.genres });
    }
  }

  return [...picked.values()]
    .sort((x, y) => x.a - y.a || x.b - y.b)
    .map(({ a, b, tags, genres }) => ({
      source: nodes[a].id,
      target: nodes[b].id,
      type: tags > 0 ? 'shared_tag' : 'shared_genre',
      weight: tags + genres * 0.5,
    }));
}

/**
 * Every thread to draw: the reader's own ribbons, and the derived ones except where a ribbon already joins the pair.
 *
 * @param {SkyEdge[]} manual
 * @param {SkyEdge[]} derived
 */
export function allThreads(manual, derived) {
  const drawn = new Set(manual.map((e) => pairKey(e.source, e.target)));
  return [...manual, ...derived.filter((e) => !drawn.has(pairKey(e.source, e.target)))];
}

/**
 * The books a book shares the most with, among `candidates`, for a book's own page.
 * Same weighing as `deriveEdges`, from one book's side.
 *
 * @param {string[]} tags the book's tags
 * @param {{ id: string, tags: string[] }[]} candidates other books, with their tags
 * @param {Map<string, number>} held how many books hold each tag (of `total`)
 * @param {number} total books in the library
 * @param {number} [limit]
 * @returns {{ id: string, shared: string[], score: number }[]}
 */
export function nearestBooks(tags, candidates, held, total, limit = 8) {
  const mine = new Set(tags);
  return candidates
    .map((candidate) => {
      const shared = [...new Set(candidate.tags)].filter((tag) => mine.has(tag));
      return { id: candidate.id, shared, score: shared.reduce((sum, tag) => sum + worth(Math.max(2, held.get(tag) ?? 2), Math.max(total, 2)), 0) };
    })
    .filter((found) => found.shared.length > 0)
    .sort((x, y) => y.score - x.score || x.id.localeCompare(y.id))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// where things are, and the camera
// ---------------------------------------------------------------------------

/** @typedef {{ x: number, y: number, k: number }} Camera */
/** @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} Bounds */

export const MIN_ZOOM = 0.04;
export const MAX_ZOOM = 4.5;

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));

/**
 * The box around some stars, with room for their glow and labels.
 *
 * @param {{ x: number, y: number, r: number }[]} points
 * @returns {Bounds | null}
 */
export function boundsOf(points) {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x - p.r - 50);
    maxX = Math.max(maxX, p.x + p.r + 50);
    minY = Math.min(minY, p.y - p.r - 30);
    maxY = Math.max(maxY, p.y + p.r + 55);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * A camera that frames `bounds` in a stage, leaving room above and below for the controls.
 *
 * @param {{ w: number, h: number }} stage
 * @param {Bounds | null} bounds
 * @param {{ top?: number, bottom?: number, side?: number }} [room]
 * @returns {Camera}
 */
export function fitCamera(stage, bounds, { top = 130, bottom = 90, side = 24 } = {}) {
  if (!stage.w || !stage.h || !bounds) return { x: 0, y: 0, k: 1 };
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const free = Math.max(120, stage.h - top - bottom);
  const k = clamp(Math.min((stage.w - side * 2) / bw, free / bh), MIN_ZOOM, 1.5);
  return { k, x: (stage.w - bw * k) / 2 - bounds.minX * k, y: top + (free - bh * k) / 2 - bounds.minY * k };
}

/**
 * Zoom by `factor` while the point under (px, py) stays where it is.
 *
 * @param {Camera} cam
 * @param {number} px
 * @param {number} py
 * @param {number} factor
 * @returns {Camera}
 */
export function zoomAt(cam, px, py, factor) {
  const k = clamp(cam.k * factor, MIN_ZOOM, MAX_ZOOM);
  const r = k / cam.k;
  return { k, x: px - (px - cam.x) * r, y: py - (py - cam.y) * r };
}

/** @param {Camera} cam */
export const worldToScreen = (cam, /** @type {number} */ x, /** @type {number} */ y) => ({ x: x * cam.k + cam.x, y: y * cam.k + cam.y });

/** @param {Camera} cam */
export const screenToWorld = (cam, /** @type {number} */ x, /** @type {number} */ y) => ({ x: (x - cam.x) / cam.k, y: (y - cam.y) / cam.k });

/**
 * A camera centred on a world point at zoom `k`.
 *
 * @param {{ w: number, h: number }} stage
 * @param {{ x: number, y: number }} point
 * @param {number} k
 * @param {{ shiftX?: number, shiftY?: number }} [shift] move the point off-centre (to clear a side panel)
 * @returns {Camera}
 */
export function centreOn(stage, point, k, { shiftX = 0, shiftY = 0 } = {}) {
  return { k, x: stage.w / 2 + shiftX - point.x * k, y: stage.h / 2 + shiftY - point.y * k };
}

/**
 * The star an arrow key moves to: the nearest one roughly in that direction. A star that is
 * straight ahead beats a nearer one off to the side.
 *
 * @param {{ id: string, x: number, y: number }[]} points
 * @param {string | null} fromId
 * @param {'left' | 'right' | 'up' | 'down'} direction
 * @returns {string | null}
 */
export function neighbourInDirection(points, fromId, direction) {
  const from = points.find((p) => p.id === fromId);
  if (!from) return points[0]?.id ?? null;
  const heading = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[direction];
  let best = null;
  let bestCost = Infinity;
  for (const p of points) {
    if (p.id === from.id) continue;
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    const distance = Math.hypot(dx, dy) || 1e-6;
    let off = Math.abs(Math.atan2(dy, dx) - heading);
    if (off > Math.PI) off = Math.PI * 2 - off;
    if (off > Math.PI / 2) continue; // behind
    const cost = distance * (1 + (off / (Math.PI / 4)) ** 2);
    if (cost < bestCost) {
      bestCost = cost;
      best = p.id;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// names for the sky
// ---------------------------------------------------------------------------

/**
 * The tags to write across the sky, like the names of constellations: ones held by a few books
 * (not nearly all of them) that sit close together. Each is placed at the middle of its books.
 *
 * @param {SkyNode[]} nodes
 * @param {Record<string, [number, number]>} positions
 * @param {number} [max]
 * @returns {{ tag: string, x: number, y: number, count: number }[]}
 */
export function themeLabels(nodes, positions, max = 6) {
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const node of nodes) for (const tag of new Set(node.tags)) groups.set(tag, [...(groups.get(tag) ?? []), node.id]);

  const all = Object.values(positions);
  if (all.length === 0) return [];
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const diameter = Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));

  const scored = [...groups]
    .filter(([, ids]) => ids.length >= 3 && ids.length <= Math.max(3, nodes.length * 0.45))
    .map(([tag, ids]) => {
      const pts = ids.map((id) => positions[id]).filter(Boolean);
      const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const spread = Math.sqrt(pts.reduce((s, p) => s + (p[0] - x) ** 2 + (p[1] - y) ** 2, 0) / pts.length);
      return { tag, x, y, count: ids.length, spread: spread / diameter };
    })
    .sort((a, b) => b.count - a.count);

  // Keep the tight ones; if the sky has none, the biggest ones will do.
  const tight = scored.filter((t) => t.spread < 0.28);
  return (tight.length > 0 ? tight : scored).slice(0, max).map(({ tag, x, y, count }) => ({ tag, x, y, count }));
}

/**
 * Books and tags that match what was typed, ignoring accents and capitals.
 *
 * @param {SkyNode[]} nodes
 * @param {string} query
 * @param {number} [limit]
 * @returns {{ books: SkyNode[], tags: { tag: string, count: number }[] }}
 */
export function searchSky(nodes, query, limit = 8) {
  const words = plain(query).split(' ').filter(Boolean);
  if (words.length === 0) return { books: [], tags: [] };

  const books = nodes
    .filter((node) => {
      const text = plain(`${node.title ?? ''} ${node.author ?? ''}`);
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => {
      // A title that starts with the search comes first.
      const starts = (/** @type {SkyNode} */ n) => (plain(n.title).startsWith(words[0]) ? 0 : 1);
      return starts(a) - starts(b) || String(a.title).localeCompare(String(b.title));
    })
    .slice(0, limit);

  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const node of nodes) for (const tag of new Set(node.tags)) if (words.every((word) => plain(tag).includes(word))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 4);

  return { books, tags };
}

// ---------------------------------------------------------------------------
// saved places
// ---------------------------------------------------------------------------

/** How many stars a saved layout may hold. */
export const MAX_SAVED_STARS = 5000;

/**
 * Check a layout sent to be saved: ids the caller accepts, two finite numbers each,
 * kept within a sensible distance and rounded to whole pixels. Returns null if it is not a layout at all.
 *
 * @param {unknown} input
 * @param {(id: string) => boolean} validId
 * @returns {Record<string, [number, number]> | null}
 */
export function cleanLayout(input, validId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const entries = Object.entries(/** @type {Record<string, unknown>} */ (input));
  if (entries.length > MAX_SAVED_STARS) return null;
  /** @type {Record<string, [number, number]>} */
  const out = {};
  for (const [id, place] of entries) {
    if (!validId(id) || !Array.isArray(place) || place.length !== 2) return null;
    const [x, y] = place;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (Math.abs(x) > 200000 || Math.abs(y) > 200000) return null;
    out[id] = [Math.round(x), Math.round(y)];
  }
  return out;
}
