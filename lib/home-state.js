// @ts-check
/**
 * Pure changes to a cached /api/home answer, so logging a few pages on the home
 * page moves the numbers at once. Nothing here touches its input.
 *
 * @typedef {import('./types.js').HomeData} HomeData
 */

/**
 * Add (or, with a negative number, take back) pages for a book being read:
 * its progress, today's pages, the year's total and the streak.
 *
 * @param {HomeData | undefined} home
 * @param {string} bookId
 * @param {number} pages
 * @param {string} today YYYY-MM-DD in the reader's timezone
 * @returns {HomeData | undefined}
 */
export function withLoggedPages(home, bookId, pages, today) {
  if (!home) return home;
  const a = home.analytics;

  const currentlyReading = a.currentlyReading.map((r) =>
    r.book_id === bookId ? { ...r, progress: Math.max(0, Number(r.progress || 0) + pages) } : r
  );

  const before = a.heatmapData[today];
  const dayPages = Math.max(0, (before?.pages || 0) + pages);
  const sessions = Math.max(0, (before?.sessions || 0) + (pages >= 0 ? 1 : -1));
  const heatmapData = { ...a.heatmapData };
  if (sessions === 0) delete heatmapData[today];
  else heatmapData[today] = { pages: dayPages, minutes: before?.minutes || 0, sessions };

  // The first session of a day extends the streak by a day (from zero, it starts one).
  // Taking back the day's only session takes that day off again.
  let streak = a.streak;
  if (!before && pages > 0) streak = { current: a.streak.current + 1, longest: Math.max(a.streak.longest, a.streak.current + 1) };
  else if (before && sessions === 0) streak = { current: Math.max(0, a.streak.current - 1), longest: a.streak.longest };

  return { ...home, analytics: { ...a, currentlyReading, totalPages: Math.max(0, a.totalPages + pages), heatmapData, streak } };
}

/**
 * Move a book from "up next" to "reading".
 *
 * @param {HomeData | undefined} home
 * @param {string} bookId
 * @returns {HomeData | undefined}
 */
export function withStartedReading(home, bookId) {
  if (!home) return home;
  const picked = home.upNext.find((u) => u.book_id === bookId);
  if (!picked) return home;
  return {
    ...home,
    upNext: home.upNext.filter((u) => u.book_id !== bookId),
    analytics: { ...home.analytics, currentlyReading: [{ ...picked, progress: 0, started_at: null }, ...home.analytics.currentlyReading] },
  };
}

/**
 * A book that has been finished stops being "currently reading".
 *
 * @param {HomeData | undefined} home
 * @param {string} bookId
 * @returns {HomeData | undefined}
 */
export function withoutReading(home, bookId) {
  if (!home) return home;
  const a = home.analytics;
  return { ...home, analytics: { ...a, currentlyReading: a.currentlyReading.filter((r) => r.book_id !== bookId) } };
}
