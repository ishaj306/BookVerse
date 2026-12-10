// @ts-check
'use client';

import { useCallback, useRef, useState } from 'react';
import useSWR, { mutate as globalMutate, useSWRConfig } from 'swr';
import useSWRInfinite from 'swr/infinite';

/**
 * Call one of our own API routes. Throws an Error with the server's message and
 * its HTTP `status`.
 *
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 * @returns {Promise<any>}
 */
export async function api(path, options = {}) {
  const { method = 'GET', body } = options;
  // Development only: /mock turns on sample data. This whole block is removed
  // from production builds, so the fixtures are never shipped.
  if (process.env.NODE_ENV !== 'production' && typeof document !== 'undefined' && document.cookie.includes('bv_mock=1')) {
    const { mockApi } = await import('./mock-api');
    return mockApi(path, { method, body });
  }

  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    // empty or non-JSON body
  }

  if (!response.ok) {
    const error = /** @type {Error & { status?: number }} */ (new Error(data?.error || `Something went wrong (${response.status})`));
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Fetch the reader's full export and hand it to the browser as a saved file. */
export async function downloadExport() {
  const data = await api('/api/export');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bookverse-export-${localToday()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');

/** The reader's local date as YYYY-MM-DD (what the API wants for `today`). */
export function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Settings for the shared cache (see <SWRConfig> in the app layout).
 *  - A request made twice within two seconds is made once.
 *  - Coming back to the tab refreshes what is on screen, at most every 15 seconds.
 *  - A failed load is retried twice if the server (not the request) was at fault.
 *    A 401 or 404 will not get better by asking again.
 */
export const swrOptions = {
  dedupingInterval: 2000,
  focusThrottleInterval: 15000,
  revalidateOnFocus: true,
  shouldRetryOnError: true,
  /** @type {(error: Error & { status?: number }, key: string, config: unknown, revalidate: (opts: { retryCount: number }) => void, opts: { retryCount: number }) => void} */
  onErrorRetry(error, _key, _config, revalidate, { retryCount }) {
    if (error.status && error.status < 500) return;
    if (retryCount >= 2) return;
    setTimeout(() => revalidate({ retryCount }), 2500 * (retryCount + 1));
  },
};

/**
 * Load JSON from an API route, shared across the whole app. Pass null to skip.
 *
 * Every page that asks for the same path shares one request and one copy.
 * Going back to a page shows what it showed before at once and refreshes it in
 * the background, so nothing flashes back to a skeleton. After a change, call
 * `invalidate()` (or `optimistic()`) to bring the affected paths up to date.
 *
 * `loading` is true only until the first answer for a path arrives. `error`
 * keeps the old `data` on screen when a refresh fails.
 *
 * @template [T=any]
 * @param {string | null} path
 * @param {import('swr').SWRConfiguration} [options]
 */
export function useApi(path, options) {
  const { data, error, isLoading, isValidating, mutate } = useSWR(path, (/** @type {string} */ key) => api(key), options);
  const reload = useCallback(() => mutate(), [mutate]);

  return {
    /** @type {T | null} */
    data: data ?? null,
    /** @type {string | null} */
    error: error ? error.message : null,
    /** HTTP status of the failure (404, 401, 500...), or null for success and network errors. */
    status: /** @type {number | null} */ (error?.status ?? null),
    loading: Boolean(path) && isLoading,
    /** True while a refresh is in flight, even if data is already showing. */
    validating: isValidating,
    reload,
    mutate,
  };
}

/**
 * Refresh every cached request whose path starts with one of `prefixes`
 * ("/api/library", "/api/folio/"). Pages showing them update on their own.
 *
 * @param {...string} prefixes
 */
export function invalidate(...prefixes) {
  // Lists that load page after page keep their own state under a "$inf$" key; refresh those too.
  return globalMutate((/** @type {unknown} */ key) => typeof key === 'string' && prefixes.some((p) => key.startsWith(p) || key.startsWith('$inf$' + p)));
}

/**
 * A list that loads one page at a time ("Load more"). `pathFor(index, previous)`
 * gives the path of page `index` (0 is the first), given the page before it (null
 * for the first); return null to load nothing yet. By default a page that comes
 * back with no rows (`data: []`) ends the list; `done(page)` says it another way
 * (for pages that know whether more follows). Shares the same cache as `useApi`.
 *
 * `keepPrevious` keeps the old list on screen while a new one (another search, another
 * filter) loads, so it dims instead of flashing back to a skeleton.
 *
 * @template [T=any]
 * @param {(index: number, previous: T | null) => string | null} pathFor
 * @param {{ done?: (page: T) => boolean, keepPrevious?: boolean }} [options]
 */
export function useApiPages(pathFor, { done, keepPrevious = false } = {}) {
  const isDone = done ?? ((/** @type {any} */ page) => Array.isArray(page?.data) && page.data.length === 0);
  const { data, error, size, setSize, isLoading, isValidating, mutate } = useSWRInfinite(
    (/** @type {number} */ index, /** @type {any} */ previous) => (previous && isDone(previous) ? null : pathFor(index, previous)),
    (/** @type {string} */ key) => api(key),
    { keepPreviousData: keepPrevious }
  );
  /** @type {T[]} */
  const pages = data || [];
  return {
    pages,
    error: /** @type {string | null} */ (error ? error.message : null),
    loading: isLoading,
    validating: isValidating,
    /** True while a page after the first is on its way. */
    loadingMore: isValidating && size > pages.length,
    /** True when the last page loaded says there is nothing after it. */
    finished: pages.length > 0 && isDone(pages[pages.length - 1]),
    loadMore: () => setSize(size + 1),
    reload: () => mutate(),
  };
}

/**
 * Change what a page shows straight away, send the request, and put things
 * back (and rethrow) if it fails. The path is refreshed from the server when
 * the request finishes, so the screen ends up showing what is really stored.
 *
 * @template T
 * @param {string} key the API path whose cached answer is being changed
 * @param {(current: T | undefined) => T | undefined} update how the cached answer changes
 * @param {() => Promise<unknown>} request the real change
 */
export function optimistic(key, update, request) {
  return globalMutate(
    key,
    async (/** @type {T | undefined} */ current) => {
      await request();
      return update(current);
    },
    { optimisticData: update, rollbackOnError: true, populateCache: true, revalidate: true }
  );
}

/**
 * Make changes to what a page shows the instant they are asked for, and send
 * them to the server one at a time, in order (so two quick taps cannot cross
 * each other on the way). When the last one lands, the page is refreshed from
 * the server, so it always ends up showing what is really stored; a failed
 * change is reported and the refresh puts things back.
 *
 * Each request is handed the page's data as it is when the request runs (with
 * every change made so far applied), so a request can work out what to send
 * from that rather than from what the screen showed when the tap happened.
 *
 * @template T
 * @param {string | null} key the API path the page is showing, e.g. "/api/folio/abc"
 * @param {{ onError?: (error: Error) => void, onSettled?: () => void }} [handlers]
 *        `onSettled` runs once the queue has emptied (a good moment to refresh other pages)
 */
export function useChanges(key, { onError, onSettled } = {}) {
  const { cache } = useSWRConfig();
  const queue = useRef(/** @type {Promise<unknown>} */ (Promise.resolve()));
  const inFlight = useRef(0);
  const [busy, setBusy] = useState(false);

  const apply = useCallback(
    /**
     * @param {((current: T | undefined) => T | undefined) | null} update what the page shows right now
     * @param {(current: T | undefined) => Promise<unknown>} request the real change
     */
    (update, request) => {
      if (key && update) globalMutate(key, update, { revalidate: false });
      inFlight.current += 1;
      setBusy(true);
      queue.current = queue.current
        .then(() => request(key ? cache.get(key)?.data : undefined))
        .catch((error) => onError?.(error))
        .then(() => {
          inFlight.current -= 1;
          if (inFlight.current > 0) return;
          setBusy(false);
          if (key) globalMutate(key);
          onSettled?.();
        });
    },
    [key, cache, onError, onSettled]
  );

  return { apply, busy };
}

export const STATUS_LABELS = {
  want: 'Want to read',
  reading: 'Reading',
  read: 'Read',
  paused: 'Paused',
  dnf: 'Did not finish',
};

export const STATUSES = ['want', 'reading', 'read', 'paused', 'dnf'];

/**
 * Title-case a lowercase genre/tag for display.
 * @param {string} text
 */
export function titleCase(text) {
  return String(text).replace(/\b\w/g, (c) => c.toUpperCase());
}
