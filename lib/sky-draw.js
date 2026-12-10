/**
 * Drawing the sky on a canvas. One function paints a whole frame from a plain
 * description of the scene (where the stars are, which is chosen, where the camera
 * is), so the component only has to keep that description up to date.
 *
 * A canvas is used instead of one SVG element per star and per thread because a
 * library of a thousand books has thousands of both: a canvas redraws them in a
 * few milliseconds, and the camera can move without touching React at all.
 */

import { coverUrlAt } from './covers.js';

const THREAD = '#F5C2D2';
const GLOW = '#F7A8C0';

/**
 * Pearls and glows are painted once and stamped, rather than built from a
 * gradient for every star in every frame.
 */
export function createSprites() {
  const size = 128;
  /** @param {[number, string][]} stops */
  const pearl = (stops) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(size * 0.34, size * 0.28, 0, size * 0.34, size * 0.28, size * 0.8);
    for (const [at, colour] of stops) gradient.addColorStop(at, colour);
    g.fillStyle = gradient;
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    g.fill();
    return canvas;
  };
  const glow = document.createElement('canvas');
  glow.width = glow.height = size;
  const g = glow.getContext('2d');
  g.fillStyle = GLOW;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  g.fill();

  return {
    pearl: pearl([[0, '#fff'], [0.3, '#F8EFEA'], [0.75, '#E2D0CA'], [1, '#C6AFA9']]),
    rose: pearl([[0, '#fff'], [0.25, '#FFEAF1'], [0.6, '#F6BBD0'], [1, '#D9789B']]),
    glow,
  };
}

const short = (/** @type {string} */ title) => (title.length > 24 ? `${title.slice(0, 23)}…` : title);

/**
 * @typedef {object} Item
 * @property {any} node
 * @property {number} x
 * @property {number} y
 * @property {number} r
 */

/**
 * @typedef {object} Scene
 * @property {number} w stage width, CSS px
 * @property {number} h
 * @property {number} dpr
 * @property {{ x: number, y: number, k: number }} cam
 * @property {number} intro 0 to 1: how far the threads have faded in
 * @property {Item[]} items the stars on show
 * @property {Map<string, Item>} byId
 * @property {{ a: string, b: string, type: string, weight: number }[]} threads
 * @property {Map<string, Set<string>>} adjacency
 * @property {Set<string>} hubs
 * @property {string | null} selectedId
 * @property {string | null} hoverId
 * @property {string | null} cursorId the star the arrow keys are on
 * @property {boolean} focused the sky has keyboard focus, so the cursor shows
 * @property {Set<string> | null} litIds when set, only these stars (and threads between them) are bright
 * @property {{ tag: string, x: number, y: number }[]} themes
 * @property {string} fontDisplay
 * @property {(url: string) => CanvasImageSource | null} image
 */

/**
 * Paint one frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Scene} s
 * @param {ReturnType<typeof createSprites>} sprites
 */
export function drawSky(ctx, s, sprites) {
  const { w, h, dpr, cam } = s;
  const k = cam.k;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w * dpr, h * dpr);
  ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * cam.x, dpr * cam.y);

  // The keyboard cursor only dims the rest of the sky while the sky has keyboard focus.
  const focusId = s.hoverId || s.selectedId || (s.focused ? s.cursorId : null);
  const dimmed = Boolean(s.litIds || focusId);
  const isLit = (/** @type {string} */ id) => (s.litIds ? s.litIds.has(id) : focusId ? id === focusId || Boolean(s.adjacency.get(focusId)?.has(id)) : true);

  // The part of the world on screen, and a margin so a star half in view still shows.
  const pad = 90 / k;
  const x0 = -cam.x / k - pad;
  const y0 = -cam.y / k - pad;
  const x1 = (w - cam.x) / k + pad;
  const y1 = (h - cam.y) / k + pad;
  const inView = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r = 0) => x + r >= x0 && x - r <= x1 && y + r >= y0 && y - r <= y1;

  // Theme names, written large and faint across the sky, like the names of constellations.
  if (k < 1.3) {
    const size = Math.min(220, Math.max(46, 22 / k));
    ctx.font = `italic ${size}px ${s.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#FFE9F0';
    ctx.globalAlpha = dimmed ? 0.05 : 0.14;
    for (const t of s.themes) if (inView(t.x, t.y, size * 3)) ctx.fillText(t.tag, t.x, t.y);
  }

  // Threads, grouped by how they look so each group is one stroke.
  /** @type {Map<string, { color: string, alpha: number, width: number, lines: number[] }>} */
  const buckets = new Map();
  for (const t of s.threads) {
    const a = s.byId.get(t.a);
    const b = s.byId.get(t.b);
    if (!a || !b) continue;
    if ((a.x < x0 && b.x < x0) || (a.x > x1 && b.x > x1) || (a.y < y0 && b.y < y0) || (a.y > y1 && b.y > y1)) continue;
    const manual = t.type === 'manual';
    const lit = !dimmed || (s.litIds ? s.litIds.has(t.a) && s.litIds.has(t.b) : t.a === focusId || t.b === focusId);
    const width = manual ? 2.6 : 1 + Math.min(t.weight, 3) * 0.7;
    const alpha = !lit ? 0.07 : dimmed ? 0.95 : manual ? 0.85 : t.type === 'shared_genre' ? 0.22 : 0.5;
    const color = lit && dimmed ? '#fff' : THREAD;
    const key = `${color}|${alpha}|${width}`;
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { color, alpha, width, lines: [] }));
    bucket.lines.push(a.x, a.y, b.x, b.y);
  }
  ctx.lineCap = 'round';
  for (const { color, alpha, width, lines } of buckets.values()) {
    ctx.globalAlpha = alpha * s.intro;
    ctx.strokeStyle = color;
    ctx.lineWidth = width / Math.max(k, 0.7);
    ctx.beginPath();
    for (let i = 0; i < lines.length; i += 4) {
      ctx.moveTo(lines[i], lines[i + 1]);
      ctx.lineTo(lines[i + 2], lines[i + 3]);
    }
    ctx.stroke();
  }

  // Stars: the quiet ones first, so a chosen star is never hidden behind its neighbours.
  const isHot = (/** @type {string} */ id) => id === s.selectedId || id === s.hoverId;
  let covers = 0;
  /** @param {Item} item */
  const star = (item) => {
    const { x, y, r, node } = item;
    if (!inView(x, y, r * 2.1)) return;
    const hot = isHot(node.id);
    const base = isLit(node.id) ? 1 : 0.22;
    if (k >= 0.3 || hot) {
      ctx.globalAlpha = base * (hot ? 0.3 : 0.08);
      ctx.drawImage(sprites.glow, x - r * 2.1, y - r * 2.1, r * 4.2, r * 4.2);
    }
    ctx.globalAlpha = base;
    ctx.drawImage(hot ? sprites.rose : sprites.pearl, x - r, y - r, r * 2, r * 2);

    // Close up, the star shows its cover.
    if (k > 1.7 && node.coverUrl && covers < 90) {
      const img = s.image(coverUrlAt(node.coverUrl, Math.ceil(r * 2 * k)) || node.coverUrl);
      if (img) {
        covers++;
        const iw = /** @type {any} */ (img).naturalWidth || /** @type {any} */ (img).width;
        const ih = /** @type {any} */ (img).naturalHeight || /** @type {any} */ (img).height;
        const side = Math.min(iw, ih);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r - 1.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, x - r, y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  };
  for (const item of s.items) if (!isHot(item.node.id)) star(item);
  for (const item of s.items) if (isHot(item.node.id)) star(item);

  // The chosen star's ring, and the ring that shows where the arrow keys are.
  ctx.globalAlpha = 1;
  const chosen = s.selectedId ? s.byId.get(s.selectedId) : null;
  if (chosen) {
    ctx.strokeStyle = '#FFD3E1';
    ctx.lineWidth = Math.max(1.5, 2 / k);
    ctx.beginPath();
    ctx.arc(chosen.x, chosen.y, chosen.r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  const cursor = s.focused && s.cursorId ? s.byId.get(s.cursorId) : null;
  if (cursor) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(2, 2.5 / k);
    ctx.setLineDash([6 / k, 5 / k]);
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, cursor.r + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Names, written in screen pixels so they stay sharp and the same size whatever the zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `600 15px ${s.fontDisplay}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;

  /** @type {{ item: Item, rank: number }[]} */
  const named = [];
  for (const item of s.items) {
    const id = item.node.id;
    if (!inView(item.x, item.y, item.r)) continue;
    const mine = isHot(id) || id === s.cursorId;
    const near = Boolean(focusId && s.adjacency.get(focusId)?.has(id));
    const lit = isLit(id);
    if (mine || near || (lit && (s.items.length <= 8 || k >= 0.8 || s.hubs.has(id)))) {
      named.push({ item, rank: mine ? 0 : near ? 1 : s.hubs.has(id) ? 2 : 3 });
    }
  }
  named.sort((p, q) => p.rank - q.rank || q.item.r - p.item.r);

  /** @type {{ x0: number, y0: number, x1: number, y1: number }[]} */
  const taken = [];
  let written = 0;
  for (const { item, rank } of named) {
    if (written >= 90) break;
    const text = short(item.node.title);
    const cx = item.x * k + cam.x;
    const cy = item.y * k + cam.y;
    const reach = item.r * k;
    const half = ctx.measureText(text).width / 2;
    // Below the star first, then above, then beside it: the first place where the name sits on no other.
    const spots = [
      { x: cx, y: cy + reach + 20 },
      { x: cx, y: cy - reach - 10 },
      { x: cx + reach + 8 + half, y: cy + 5 },
      { x: cx - reach - 8 - half, y: cy + 5 },
    ];
    const boxOf = (/** @type {{ x: number, y: number }} */ p) => ({ x0: p.x - half - 3, y0: p.y - 15, x1: p.x + half + 3, y1: p.y + 5 });
    const free = (/** @type {{ x0: number, y0: number, x1: number, y1: number }} */ box) => !taken.some((t) => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0);
    let spot = spots.find((p) => free(boxOf(p)));
    // The star being looked at always keeps its name, even if it must sit on another.
    if (!spot) {
      if (rank > 0) continue;
      spot = spots[0];
    }
    taken.push(boxOf(spot));
    written++;
    ctx.globalAlpha = isLit(item.node.id) ? 1 : 0.35;
    ctx.strokeStyle = 'rgba(10, 4, 12, 0.7)';
    ctx.strokeText(text, spot.x, spot.y);
    ctx.fillStyle = '#FFE9F0';
    ctx.fillText(text, spot.x, spot.y);
  }
  ctx.globalAlpha = 1;
}
