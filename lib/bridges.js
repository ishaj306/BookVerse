// @ts-check
/**
 * "Next for your sky": books that would join two parts of the reader's sky that are
 * not joined yet. If they read a lot of gothic and a lot of romance and little that is
 * both, a gothic romance fills a gap. Pure functions: which pairs of themes have a gap,
 * what to ask a catalogue for, and which of the answers to offer.
 */

import { authorKey, rankBooks, titleKey } from './search-rank.js';

/**
 * @typedef {object} BridgePair
 * @property {string} a one theme
 * @property {string} b the other
 * @property {number} together books the reader has that are both
 * @property {number} countA books in the first theme
 * @property {number} countB books in the second
 */

/**
 * The pairs of themes the reader reads plenty of, separately, and rarely together.
 * A theme is a genre or a tag held by a few books but not nearly all of them.
 * No theme is used in more than two pairs, so the offers do not all lean one way.
 *
 * @param {{ tags: string[], genres?: string[] }[]} nodes
 * @param {{ max?: number, pool?: number }} [options] `max` pairs, from the `pool` biggest themes
 * @returns {BridgePair[]}
 */
export function bridgePairs(nodes, { max = 3, pool = 8 } = {}) {
  const n = nodes.length;
  if (n < 6) return [];

  /** @type {Map<string, Set<number>>} */
  const holders = new Map();
  nodes.forEach((node, i) => {
    for (const raw of [...(node.genres ?? []), ...node.tags]) {
      const theme = String(raw).trim().toLowerCase();
      if (!theme) continue;
      const set = holders.get(theme) ?? new Set();
      set.add(i);
      holders.set(theme, set);
    }
  });

  const themes = [...holders]
    .filter(([, set]) => set.size >= 3 && set.size <= n * 0.6)
    .sort((x, y) => y[1].size - x[1].size || (x[0] < y[0] ? -1 : 1))
    .slice(0, pool);

  /** @type {(BridgePair & { score: number })[]} */
  const pairs = [];
  for (let i = 0; i < themes.length; i++) {
    for (let j = i + 1; j < themes.length; j++) {
      const [a, setA] = themes[i];
      const [b, setB] = themes[j];
      let together = 0;
      for (const book of setA) if (setB.has(book)) together++;
      // Not a gap if the two are mostly the same books, or one is nearly inside the other.
      if (together > 0.35 * Math.min(setA.size, setB.size)) continue;
      pairs.push({ a, b, together, countA: setA.size, countB: setB.size, score: Math.sqrt(setA.size * setB.size) / (1 + 3 * together) });
    }
  }
  pairs.sort((x, y) => y.score - x.score || (x.a + x.b < y.a + y.b ? -1 : 1));

  /** @type {Map<string, number>} */
  const used = new Map();
  /** @type {BridgePair[]} */
  const chosen = [];
  for (const { score: _score, ...pair } of pairs) {
    if (chosen.length >= max) break;
    if ((used.get(pair.a) ?? 0) >= 2 || (used.get(pair.b) ?? 0) >= 2) continue;
    used.set(pair.a, (used.get(pair.a) ?? 0) + 1);
    used.set(pair.b, (used.get(pair.b) ?? 0) + 1);
    chosen.push(pair);
  }
  return chosen;
}

/**
 * What to ask Open Library for: books in both subjects.
 *
 * @param {string} a
 * @param {string} b
 */
export function subjectQuery(a, b) {
  const clean = (/** @type {string} */ text) => text.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return `subject:"${clean(a)}" AND subject:"${clean(b)}"`;
}

/**
 * Which of what the catalogue found to offer: not a book the reader has, each book once, the
 * best-known first (and study guides last), a few per pair.
 *
 * @template {{ title: string, author?: string | null }} T
 * @param {{ pair: BridgePair, books: T[] }[]} found
 * @param {{ title?: string, author?: string | null }[]} library
 * @param {{ per?: number }} [options]
 * @returns {{ book: T, joins: [string, string] }[]}
 */
export function pickSuggestions(found, library, { per = 3 } = {}) {
  const have = new Set(library.map((b) => `${titleKey(b.title)}|${authorKey(b.author)}`));
  const offered = new Set();
  /** @type {{ book: T, joins: [string, string] }[]} */
  const out = [];
  for (const { pair, books } of found) {
    let taken = 0;
    for (const book of rankBooks(books, '')) {
      if (taken >= per) break;
      const key = `${titleKey(book.title)}|${authorKey(book.author)}`;
      if (have.has(key) || offered.has(key)) continue;
      offered.add(key);
      taken++;
      out.push({ book, joins: [pair.a, pair.b] });
    }
  }
  return out;
}
