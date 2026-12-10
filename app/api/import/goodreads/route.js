import { getAuthenticatedClients, ensureUser, handleApiError } from '@/lib/auth';
import { isMissingRelation } from '@/lib/db';
import { findOrCacheBook } from '@/lib/google-books';
import { ApiError, rateLimit, readJson } from '@/lib/http';
import { buildImportRows, sanitizeItem, uniqueByBook } from '@/lib/import';
import { isUuid } from '@/lib/validate';

export const maxDuration = 60;

const MAX_ROWS = 40;
const CONCURRENCY = 4;
const NEEDS_MIGRATION_004 =
  'Undoing an import needs a database update first. Run supabase/migrations/004_import_and_journal_search.sql in the Supabase SQL Editor (see docs/GO-LIVE.md).';

/** Run `fn` over `items` with at most `limit` in flight, keeping order. */
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * POST /api/import/goodreads
 *
 * One batch of a Goodreads import. The browser reads the CSV, shows the reader
 * what is in it, then sends the books a few at a time:
 *   { rows: [GoodreadsItem...] (at most 40), import_id: <uuid>, final?: true }
 *
 * For each book: find it (cache, Google Books, Open Library), put it on the
 * shelves with its status, rating and dates, add the reader's own shelves as
 * tags, and write a written review as an inscription dated when it was read.
 * Books already on the shelves are left exactly as they are. Everything created
 * carries `import_id`, so DELETE can take the whole import back. (Threads between
 * books are worked out from the tags when the sky is drawn, so nothing is rebuilt
 * here; the last batch's `final: true` is accepted and means nothing more.)
 *
 * Returns { processed, imported, alreadyInLibrary, skipped, failed, reviews, tags,
 * undoSupported, books: [{ id, title, tags }] } (the books are the ones just added).
 */
export async function POST(request) {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    const body = await readJson(request);

    // An empty batch is allowed only to say "that was the last one" (`final: true`), e.g. after the reader stops an import.
    if (!Array.isArray(body.rows) || (body.rows.length === 0 && body.final !== true)) throw new ApiError(400, 'rows (the books to import) is required');
    if (body.rows.length > MAX_ROWS) throw new ApiError(413, `Send at most ${MAX_ROWS} books at a time`);
    rateLimit(`import:${userId}`, 400, 60 * 60_000);

    const importId = isUuid(body.import_id) ? body.import_id : null;
    await ensureUser(userId, supabase);

    const results = await mapWithConcurrency(body.rows.map(sanitizeItem), CONCURRENCY, async (item) => {
      if (!item) return { skipped: true };
      const book = await findOrCacheBook(item, serviceClient);
      return book ? { item, book } : { failed: item.title };
    });
    const matched = uniqueByBook(results.filter((r) => r.book));
    const skipped = results.filter((r) => r.skipped).length;
    const failed = results.filter((r) => r.failed).map((r) => r.failed);

    // Library rows first. ignoreDuplicates: never overwrite a book the reader already tracks.
    const insertBooks = (rows) =>
      supabase.from('user_books').upsert(rows, { onConflict: 'user_id,book_id', ignoreDuplicates: true }).select('book_id');

    let rows = buildImportRows({ userId, importId, matched });
    let undoSupported = Boolean(importId);
    let inserted = matched.length ? await insertBooks(rows.userBooks) : { data: [], error: null };
    if (inserted.error && importId && isMissingRelation(inserted.error)) {
      // Migration 004 has not been run: import without the id (it just cannot be undone).
      undoSupported = false;
      rows = buildImportRows({ userId, importId: null, matched });
      inserted = await insertBooks(rows.userBooks);
    }
    if (inserted.error) throw inserted.error;

    // Tags and reviews only for books that were new; a book already on the shelves keeps what it has.
    const added = new Set((inserted.data || []).map((r) => r.book_id));
    const newTags = rows.tags.filter((t) => added.has(t.book_id));
    const newReviews = rows.journal.filter((j) => added.has(j.book_id));

    let tagsAdded = 0;
    if (newTags.length > 0) {
      const { error } = await supabase.from('book_tags').upsert(newTags, { onConflict: 'user_id,book_id,tag', ignoreDuplicates: true });
      // Quick tags need migration 003. Without it the books still import.
      if (error && !isMissingRelation(error)) throw error;
      if (!error) tagsAdded = newTags.length;
    }

    let reviewsAdded = 0;
    if (newReviews.length > 0) {
      const { error } = await supabase.from('journal_entries').insert(newReviews);
      if (error) throw error;
      reviewsAdded = newReviews.length;
    }

    return Response.json({
      processed: body.rows.length,
      imported: added.size,
      alreadyInLibrary: matched.length - added.size,
      skipped,
      failed,
      reviews: reviewsAdded,
      tags: tagsAdded,
      undoSupported,
      books: matched.filter((m) => added.has(m.book.id)).map((m) => ({ id: m.book.id, title: m.book.title, tags: m.item.shelves })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/import/goodreads
 *
 * Take a whole import back: every book, tag and inscription it created, and
 * nothing else. Body: { import_id }.
 */
export async function DELETE(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const body = await readJson(request);
    if (!isUuid(body.import_id)) throw new ApiError(400, 'import_id must be a valid id');

    const remove = async (table, column) => {
      const { data, error } = await supabase.from(table).delete().eq('user_id', userId).eq('import_id', body.import_id).select(column);
      if (error) {
        if (isMissingRelation(error)) throw new ApiError(503, NEEDS_MIGRATION_004);
        throw error;
      }
      return (data || []).length;
    };

    const reviews = await remove('journal_entries', 'id');
    let tags = 0;
    try {
      tags = await remove('book_tags', 'book_id');
    } catch (error) {
      // No book_tags table yet: nothing to take back there.
      if (!(error instanceof ApiError && error.status === 503)) throw error;
    }
    const books = await remove('user_books', 'id');

    return Response.json({ success: true, books, tags, reviews });
  } catch (error) {
    return handleApiError(error);
  }
}
