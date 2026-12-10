// @ts-check
/**
 * Drafts of an inscription, kept in this browser so a half-written thought
 * survives a closed tab or a dropped connection. One draft per book. Browser
 * storage can be missing or full (private windows), so every call is wrapped
 * and the page works the same without it.
 *
 * @typedef {{ content: string, quote: string, page: string, tags: string[], linkId: string }} Draft
 */

const keyFor = (/** @type {string} */ bookId) => `bv:draft:${bookId || 'none'}`;

/** @param {Partial<Draft> | null | undefined} draft */
export function isEmptyDraft(draft) {
  return !draft || (!draft.content?.trim() && !draft.quote?.trim() && !draft.page && !draft.tags?.length && !draft.linkId);
}

/**
 * @param {string} bookId
 * @returns {Draft | null}
 */
export function readDraft(bookId) {
  try {
    const raw = window.localStorage.getItem(keyFor(bookId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      content: String(parsed.content || ''),
      quote: String(parsed.quote || ''),
      page: String(parsed.page || ''),
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
      linkId: String(parsed.linkId || ''),
    };
  } catch {
    return null;
  }
}

/**
 * Save a draft, or remove it when there is nothing left in it.
 * @param {string} bookId
 * @param {Draft} draft
 * @returns {boolean} whether something is now saved
 */
export function writeDraft(bookId, draft) {
  try {
    if (isEmptyDraft(draft)) {
      window.localStorage.removeItem(keyFor(bookId));
      return false;
    }
    window.localStorage.setItem(keyFor(bookId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** @param {string} bookId */
export function clearDraft(bookId) {
  try {
    window.localStorage.removeItem(keyFor(bookId));
  } catch {
    // nothing to clear
  }
}
