'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Set the tab title once something page-specific is known (a book's name). */
export function useDocumentTitle(title) {
  useEffect(() => {
    if (title) document.title = `${title} · BookVerse`;
  }, [title]);
}

const subscribe = () => () => {};

/**
 * False while rendering on the server and during hydration, true afterwards.
 * Anything that depends on the reader's clock or locale (a greeting, a date)
 * waits for this, so the server HTML never bakes in the build machine's time.
 */
export function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

/** A value that follows `value`, but only after it has stopped changing for `ms` (for search-as-you-type). */
export function useDebounced(value, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/**
 * A choice the reader makes once and expects to find again (shelf or list view),
 * kept in this browser. It reads as `fallback` on the server and during hydration, so
 * the page matches what the server drew, then switches to the saved choice.
 *
 * @template {string} T
 * @param {string} key
 * @param {readonly T[]} options the values that may be stored
 * @param {T} fallback
 * @returns {[T, (value: T) => void]}
 */
export function useStoredChoice(key, options, fallback) {
  const event = `bv-choice:${key}`;
  const subscribe = useCallback(
    (/** @type {() => void} */ notify) => {
      window.addEventListener('storage', notify);
      window.addEventListener(event, notify);
      return () => {
        window.removeEventListener('storage', notify);
        window.removeEventListener(event, notify);
      };
    },
    [event]
  );
  const read = () => {
    try {
      const stored = localStorage.getItem(key);
      return options.includes(/** @type {T} */ (stored)) ? /** @type {T} */ (stored) : fallback;
    } catch {
      return fallback;
    }
  };
  const value = useSyncExternalStore(subscribe, read, () => fallback);
  const set = useCallback(
    (/** @type {T} */ next) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        // Storage is blocked: the choice lasts until the page is closed.
      }
      window.dispatchEvent(new Event(event));
    },
    [key, event]
  );
  return [value, set];
}
