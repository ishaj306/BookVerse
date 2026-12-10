// @ts-check
/**
 * Cover image URL helpers. Pure functions, shared by the server (when a book is
 * cached) and the browser (when a cover is drawn).
 *
 * Google Books hands back `zoom=1` thumbnails (about 128 px wide) with a
 * page-curl effect baked into the picture (`edge=curl`). The same image id is
 * served at larger zooms, so we ask for the size we need instead.
 */

const GOOGLE_HOSTS = new Set(['books.google.com', 'books.googleusercontent.com']);

/** Approximate rendered widths for each Google zoom level. */
const GOOGLE_ZOOMS = [
  [1, 128],
  [2, 300],
  [3, 575],
];

/**
 * @param {string} url
 * @returns {URL | null}
 */
function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** @param {URL} u */
function isGoogleCover(u) {
  return GOOGLE_HOSTS.has(u.hostname) && u.searchParams.has('id');
}

/** Always https, and without Google's baked-in page curl. */
export function cleanCoverUrl(url) {
  if (!url) return null;
  const u = parse(String(url).replace(/^http:\/\//i, 'https://'));
  if (!u) return null;
  if (isGoogleCover(u)) u.searchParams.delete('edge');
  return u.toString();
}

/** The same Google cover at a given zoom (1 small, 2 medium, 3 large). */
export function googleCoverAt(url, zoom) {
  const u = parse(url);
  if (!u || !isGoogleCover(u)) return url;
  u.searchParams.set('zoom', String(zoom));
  u.searchParams.delete('edge');
  return u.toString();
}

/**
 * `src`, `srcSet` and `sizes` for an <img>. Covers we can't resize come back
 * as a plain `src`.
 *
 * @param {string | null | undefined} url
 * @param {number} [displayWidth] CSS pixels the cover is drawn at, when known
 */
export function coverImage(url, displayWidth) {
  const clean = cleanCoverUrl(url);
  if (!clean) return null;
  const u = parse(clean);

  if (u && isGoogleCover(u)) {
    const srcSet = GOOGLE_ZOOMS.map(([zoom, w]) => `${googleCoverAt(clean, zoom)} ${w}w`).join(', ');
    // Without a known width, assume a mid-size card so the browser still picks sensibly.
    const sizes = displayWidth ? `${Math.round(displayWidth)}px` : '(min-width: 900px) 220px, 45vw';
    return { src: googleCoverAt(clean, displayWidth && displayWidth > 150 ? 2 : 1), srcSet, sizes };
  }

  if (u?.hostname === 'covers.openlibrary.org') {
    const small = clean.replace(/-L\.jpg/, '-M.jpg');
    if (small !== clean) {
      return { src: displayWidth && displayWidth > 90 ? clean : small, srcSet: `${small} 180w, ${clean} 500w`, sizes: displayWidth ? `${Math.round(displayWidth)}px` : '(min-width: 900px) 220px, 45vw' };
    }
  }

  return { src: clean };
}

/** One URL for places that can't use srcSet (SVG <image>, link previews). */
export function coverUrlAt(url, width) {
  const clean = cleanCoverUrl(url);
  if (!clean) return null;
  const u = parse(clean);
  if (u && isGoogleCover(u)) {
    const [zoom] = GOOGLE_ZOOMS.find(([, w]) => w >= width * 1.5) || GOOGLE_ZOOMS[GOOGLE_ZOOMS.length - 1];
    return googleCoverAt(clean, zoom);
  }
  return clean;
}
