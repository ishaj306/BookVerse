import { getAuthenticatedClients, ensureUser, handleApiError } from '@/lib/auth';
import { ApiError, readJson } from '@/lib/http';
import { loadLibrary, parseLibraryParams, tidyRows } from '@/lib/library-query';
import {
  optionalDate,
  optionalNumber,
  optionalRating,
  requireStatus,
  requireUuid,
  resolveToday,
} from '@/lib/validate';

/** The most books one bulk change may touch. */
const BULK_MAX = 100;

/**
 * GET /api/library?status=&shelf=&q=&sort=&book_id=&limit=&offset=&counts=1
 *
 * The user's books, each with its book attached (a lean set of columns, fetched
 * in the same query). `q` is words that must each be in the title or the author,
 * `shelf` a shelf's id, `sort` one of recent (the default), added, finished,
 * rating, title, author, pages. Pages are `limit` books from `offset`.
 *
 * Returns { data, total, offset } (total is of everything that matches, not just
 * this page) and, with `counts=1`, { counts } by status under the same shelf and words.
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);
    const params = parseLibraryParams(searchParams);

    const { list, counts } = await loadLibrary(supabase, userId, params, searchParams.get('counts') === '1');

    return Response.json({ data: tidyRows(list.data), total: list.count ?? 0, offset: params.offset, ...(counts ? { counts } : {}) });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/library
 *
 * Add a book to the user's library (or change its status if already there).
 * Body: { book_id, status, started_at?, finished_at?, today? }
 * `today` is the reader's local date (YYYY-MM-DD), used for auto-set dates.
 */
export async function POST(request) {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    const body = await readJson(request);

    const bookId = requireUuid(body.book_id, 'book_id');
    const status = requireStatus(body.status);
    const today = resolveToday(body.today);

    const { data: book } = await serviceClient
      .from('book_cache')
      .select('id')
      .eq('id', bookId)
      .maybeSingle();
    if (!book) throw new ApiError(404, 'Book not found. Search for it first.');

    await ensureUser(userId, supabase);

    const row = { user_id: userId, book_id: bookId, status };
    const startedAt =
      optionalDate(body.started_at, 'started_at') || (status === 'reading' ? today : null);
    if (startedAt) row.started_at = startedAt;
    const finishedAt = optionalDate(body.finished_at, 'finished_at') || (status === 'read' ? today : null);
    if (finishedAt) row.finished_at = finishedAt;

    const { data, error } = await supabase
      .from('user_books')
      .upsert(row, { onConflict: 'user_id,book_id' })
      .select()
      .single();
    if (error) throw error;

    return Response.json({ data }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Move several books to one status at once: the books whose ids are given,
 * and only the reader's own. A book that gets started or finished this way gets
 * today's date unless it already has one.
 */
async function changeStatusOfMany(supabase, userId, body) {
  if (!Array.isArray(body.ids) || body.ids.length === 0) throw new ApiError(400, 'ids must be a list of books');
  if (body.ids.length > BULK_MAX) throw new ApiError(400, `At most ${BULK_MAX} books can be changed at once`);
  const ids = [...new Set(body.ids.map((id) => requireUuid(id, 'ids')))];
  const status = requireStatus(body.status);
  const today = resolveToday(body.today);

  const { data, error } = await supabase
    .from('user_books')
    .update({ status })
    .in('id', ids)
    .eq('user_id', userId)
    .select('id, status');
  if (error) throw error;

  const datedField = status === 'read' ? 'finished_at' : status === 'reading' ? 'started_at' : null;
  if (datedField) {
    const { error: datesError } = await supabase.from('user_books').update({ [datedField]: today }).in('id', ids).eq('user_id', userId).is(datedField, null);
    if (datesError) throw datesError;
  }
  return Response.json({ data: data || [], updated: (data || []).length });
}

/**
 * PATCH /api/library
 *
 * Update a book in the library.
 * Body: { id, status?, progress?, rating?, started_at?, finished_at?, today? }
 * or, to move many books to one status: { ids: [...], status, today? } (up to 100).
 */
export async function PATCH(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const body = await readJson(request);
    if (body.ids !== undefined) return await changeStatusOfMany(supabase, userId, body);

    const id = requireUuid(body.id, 'id');
    const today = resolveToday(body.today);
    const updates = {};

    if (body.status !== undefined) updates.status = requireStatus(body.status);
    if (body.progress !== undefined) {
      updates.progress = optionalNumber(body.progress, 'progress', { min: 0, max: 100000 }) ?? 0;
    }
    if (body.rating !== undefined) updates.rating = optionalRating(body.rating);
    if (body.started_at !== undefined) updates.started_at = optionalDate(body.started_at, 'started_at');
    if (body.finished_at !== undefined) updates.finished_at = optionalDate(body.finished_at, 'finished_at');

    if (Object.keys(updates).length === 0) {
      throw new ApiError(400, 'Nothing to update. Allowed: status, progress, rating, started_at, finished_at');
    }

    // Sensible dates when the status moves, unless the caller set them.
    if (updates.status === 'read' && body.finished_at === undefined) updates.finished_at = today;
    if (updates.status === 'reading' && body.started_at === undefined) updates.started_at = today;

    const { data, error } = await supabase
      .from('user_books')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;

    return Response.json({ data });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/library
 *
 * Remove a book from the library, along with its constellation connections.
 * Body: { id }
 */
export async function DELETE(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const body = await readJson(request);
    const id = requireUuid(body.id, 'id');

    const { data: removed, error } = await supabase
      .from('user_books')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('book_id')
      .maybeSingle();
    if (error) throw error;
    if (!removed) throw new ApiError(404, 'Book not found in your library');

    const { error: connError } = await supabase
      .from('book_connections')
      .delete()
      .eq('user_id', userId)
      .or(`from_book_id.eq.${removed.book_id},to_book_id.eq.${removed.book_id}`);
    if (connError) console.error('Failed to clean up connections:', connError);

    return Response.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
