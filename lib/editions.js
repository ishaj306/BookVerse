// @ts-check
/**
 * What the catalogue knows about one edition, as a line a reader can use to tell
 * it from another: "Penguin Classics · 2003 · 352 pages · Spanish".
 */

/**
 * @typedef {object} EditionFacts
 * @property {string | null} [publisher]
 * @property {string | null} [publication_date]
 * @property {number | null} [pages]
 * @property {string | null} [language] two-letter code ("en")
 */

/**
 * The year of a catalogue date. Google often gives only a year, which is stored as
 * "2011-01-01", so only the year is ever shown.
 *
 * @param {string | null | undefined} date
 */
export function yearOf(date) {
  const year = /^(\d{4})/.exec(String(date ?? ''))?.[1];
  return year && year !== '0000' ? year : null;
}

/**
 * What `editionLine` needs in the browser: language names in the reader's own
 * language ("Spanish", "español"), and no mention of the reader's own language.
 */
export function readerEditionOptions() {
  const own = (typeof navigator !== 'undefined' && navigator.language) || 'en';
  /** @type {Intl.DisplayNames | null} */
  let names = null;
  try {
    names = new Intl.DisplayNames([own], { type: 'language' });
  } catch {
    // No language names here: languages simply go unmentioned.
  }
  return {
    skipLanguage: own,
    /** @param {string} code */
    languageName(code) {
      try {
        return names?.of(code) ?? null;
      } catch {
        return null;
      }
    },
  };
}

/**
 * @param {EditionFacts} edition
 * @param {{ languageName?: (code: string) => string | null | undefined, skipLanguage?: string | null }} [options]
 *        `languageName` turns "es" into "Spanish"; `skipLanguage` is the reader's own language,
 *        which goes unmentioned (an English edition does not need to say it is English).
 */
export function editionLine(edition, { languageName, skipLanguage } = {}) {
  const parts = [];
  const publisher = String(edition.publisher ?? '').trim();
  if (publisher) parts.push(publisher.length > 40 ? `${publisher.slice(0, 39)}…` : publisher);
  const year = yearOf(edition.publication_date);
  if (year) parts.push(year);
  if (edition.pages && edition.pages > 0) parts.push(`${edition.pages} pages`);
  const code = String(edition.language ?? '').slice(0, 2).toLowerCase();
  if (code && code !== String(skipLanguage ?? '').slice(0, 2).toLowerCase()) {
    const name = languageName?.(code);
    if (name) parts.push(name);
  }
  return parts.join(' · ');
}
