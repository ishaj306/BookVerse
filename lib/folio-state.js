// @ts-check
/**
 * Pure changes to a cached /api/folio answer, so a tap shows its effect at
 * once (the real change is sent in the background, and the screen settles on
 * whatever the server says). None of these touch their input.
 *
 * @typedef {import('./types.js').Folio} Folio
 * @typedef {import('./types.js').Status} Status
 */

/**
 * Move a shelved book to another status. A book that is not in the library yet
 * is left alone: adding it needs the server's answer (its library id), so that
 * one is not shown ahead of time.
 *
 * @param {Folio | undefined} folio
 * @param {Status} status
 * @param {string} [today] YYYY-MM-DD, for the date a status starts or finishes on
 * @returns {Folio | undefined}
 */
export function withStatus(folio, status, today) {
  if (!folio?.entry) return folio;
  const { entry } = folio;
  return {
    ...folio,
    entry: {
      ...entry,
      status,
      started_at: status === 'reading' && !entry.started_at ? today ?? null : entry.started_at,
      finished_at: status === 'read' && !entry.finished_at ? today ?? null : entry.finished_at,
    },
  };
}

/**
 * @param {Folio | undefined} folio
 * @param {number | null} rating 0.5 to 5, or null for none
 * @returns {Folio | undefined}
 */
export function withRating(folio, rating) {
  if (!folio?.entry) return folio;
  return { ...folio, entry: { ...folio.entry, rating } };
}

/**
 * @param {Folio | undefined} folio
 * @param {number} progress the page the reader is now on
 * @returns {Folio | undefined}
 */
export function withProgress(folio, progress) {
  if (!folio?.entry) return folio;
  return { ...folio, entry: { ...folio.entry, progress: Math.max(0, progress) } };
}

/**
 * Take one reading session out of the list, and its pages off the progress.
 * @param {Folio | undefined} folio
 * @param {string} sessionId
 * @returns {Folio | undefined}
 */
export function withoutSession(folio, sessionId) {
  if (!folio) return folio;
  const gone = folio.sessions.find((s) => s.id === sessionId);
  if (!gone) return folio;
  const entry = folio.entry ? { ...folio.entry, progress: Math.max(0, Number(folio.entry.progress || 0) - (gone.pages_read || 0)) } : folio.entry;
  return { ...folio, entry, sessions: folio.sessions.filter((s) => s.id !== sessionId) };
}

/**
 * Put the book on a shelf, or take it off.
 * @param {Folio | undefined} folio
 * @param {string} shelfId
 * @param {boolean} on
 * @returns {Folio | undefined}
 */
export function withShelf(folio, shelfId, on) {
  if (!folio) return folio;
  return { ...folio, shelves: folio.shelves.map((s) => (s.id === shelfId ? { ...s, has_book: on } : s)) };
}

/**
 * @param {Folio | undefined} folio
 * @param {string} inscriptionId
 * @returns {Folio | undefined}
 */
export function withoutInscription(folio, inscriptionId) {
  if (!folio) return folio;
  return { ...folio, inscriptions: folio.inscriptions.filter((e) => e.id !== inscriptionId) };
}

/**
 * Add a quick tag to the book. A tag that was only on an inscription becomes
 * one that is on both.
 * @param {Folio | undefined} folio
 * @param {string} tag already normalised
 * @returns {Folio | undefined}
 */
export function withTag(folio, tag) {
  if (!folio) return folio;
  const have = folio.tags.find((t) => t.tag === tag);
  if (have?.source === 'book' || have?.source === 'both') return folio;
  const tags = have
    ? folio.tags.map((t) => (t.tag === tag ? { ...t, source: /** @type {const} */ ('both') } : t))
    : [...folio.tags, { tag, source: /** @type {const} */ ('book') }];
  return { ...folio, tags };
}

/**
 * Take a quick tag off the book. A tag that is also on an inscription stays,
 * as an inscription tag.
 * @param {Folio | undefined} folio
 * @param {string} tag
 * @returns {Folio | undefined}
 */
export function withoutTag(folio, tag) {
  if (!folio) return folio;
  const tags = folio.tags.flatMap((t) => {
    if (t.tag !== tag) return [t];
    return t.source === 'both' ? [{ ...t, source: /** @type {const} */ ('inscription') }] : [];
  });
  return { ...folio, tags };
}
