import { fetchAll, isMissingRelation } from './db.js';
import { ApiError } from './http.js';
import { diffTags } from './tags.js';

export const NEEDS_MIGRATION_003 =
  'Quick tags need a database update first. Run supabase/migrations/003_book_tags.sql in the Supabase SQL Editor (see docs/GO-LIVE.md).';

/**
 * A reader's quick tags, as [{ book_id, tag }]. Empty (not an error) when
 * migration 003 has not been run yet, so the rest of the app keeps working.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {{ bookId?: string }} [options] only this book's tags
 * @returns {Promise<{ book_id: string, tag: string }[]>}
 */
export async function fetchBookTags(supabase, userId, { bookId } = {}) {
  try {
    return await fetchAll(() => {
      let query = supabase.from('book_tags').select('book_id, tag').eq('user_id', userId).order('book_id').order('tag');
      if (bookId) query = query.eq('book_id', bookId);
      return query;
    });
  } catch (error) {
    if (isMissingRelation(error)) return [];
    throw error;
  }
}

/**
 * Make a book's quick tags exactly `tags` (already normalised). Only the
 * difference is written.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} bookId
 * @param {string[]} tags
 * @returns {Promise<{ added: string[], removed: string[] }>}
 */
export async function setBookTags(supabase, userId, bookId, tags) {
  const current = (await fetchBookTags(supabase, userId, { bookId })).map((row) => row.tag);
  const { add, remove } = diffTags(current, tags);

  try {
    if (add.length > 0) {
      const { error } = await supabase
        .from('book_tags')
        .upsert(add.map((tag) => ({ user_id: userId, book_id: bookId, tag })), { onConflict: 'user_id,book_id,tag', ignoreDuplicates: true });
      if (error) throw error;
    }
    if (remove.length > 0) {
      const { error } = await supabase.from('book_tags').delete().eq('user_id', userId).eq('book_id', bookId).in('tag', remove);
      if (error) throw error;
    }
  } catch (error) {
    if (isMissingRelation(error)) throw new ApiError(503, NEEDS_MIGRATION_003);
    throw error;
  }
  return { added: add, removed: remove };
}
