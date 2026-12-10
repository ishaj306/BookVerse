import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchInChunks } from '@/lib/db';
import { ApiError, readJson } from '@/lib/http';
import { requireUuid } from '@/lib/validate';

/** The most books one request may put on a shelf or take off it. */
const BULK_MAX = 100;

/** The books a request names: `book_ids` (a list), or the single `book_id`. */
function requireBookIds(body) {
  if (body.book_ids === undefined) return [requireUuid(body.book_id, 'book_id')];
  if (!Array.isArray(body.book_ids) || body.book_ids.length === 0) throw new ApiError(400, 'book_ids must be a list of books');
  if (body.book_ids.length > BULK_MAX) throw new ApiError(400, `At most ${BULK_MAX} books can be changed at once`);
  return [...new Set(body.book_ids.map((id) => requireUuid(id, 'book_ids')))];
}

/** Load a shelf the user owns, or throw a 404. */
async function requireShelf(supabase, userId, shelfId) {
  requireUuid(shelfId, 'shelf id');
  const { data, error } = await supabase
    .from('shelves')
    .select('id')
    .eq('id', shelfId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, 'Shelf not found');
}

/**
 * GET /api/shelves/[id]/books
 *
 * Books on a shelf, with full book_cache data.
 */
export async function GET(request, { params }) {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    const { id: shelfId } = await params;
    await requireShelf(supabase, userId, shelfId);

    const { data: shelfBooks, error } = await supabase
      .from('shelf_books')
      .select('book_id, added_at')
      .eq('shelf_id', shelfId)
      .order('added_at', { ascending: false });
    if (error) throw error;

    if (!shelfBooks || shelfBooks.length === 0) return Response.json({ data: [] });

    const { data: books, error: booksError } = await serviceClient
      .from('book_cache')
      .select('*')
      .in('id', shelfBooks.map((sb) => sb.book_id));
    if (booksError) throw booksError;

    const bookMap = new Map((books || []).map((b) => [b.id, b]));
    return Response.json({
      data: shelfBooks.map((sb) => ({ ...sb, book: bookMap.get(sb.book_id) || null })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/shelves/[id]/books
 *
 * Add library books to a shelf. Body: { book_id } or { book_ids: [...] } (up to 100).
 * Only books in the reader's library are added. Returns `added` (the books that
 * were not on the shelf yet, which is what taking the change back needs) and, for
 * a list, `skipped` (the ones that are not in the library).
 */
export async function POST(request, { params }) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { id: shelfId } = await params;
    const body = await readJson(request);
    const ids = requireBookIds(body);

    await requireShelf(supabase, userId, shelfId);

    const inLibrary = new Set(
      (await fetchInChunks(ids, (part) => supabase.from('user_books').select('book_id').eq('user_id', userId).in('book_id', part))).map((row) => row.book_id)
    );
    if (body.book_ids === undefined && !inLibrary.has(ids[0])) throw new ApiError(400, 'Add this book to your library first');

    const onShelf = new Set(
      (await fetchInChunks([...inLibrary], (part) => supabase.from('shelf_books').select('book_id').eq('shelf_id', shelfId).in('book_id', part))).map((row) => row.book_id)
    );
    const added = [...inLibrary].filter((id) => !onShelf.has(id));

    let rows = [];
    if (added.length > 0) {
      const { data, error } = await supabase
        .from('shelf_books')
        .upsert(added.map((book_id) => ({ shelf_id: shelfId, book_id })), { onConflict: 'shelf_id,book_id' })
        .select();
      if (error) throw error;
      rows = data || [];
    }

    const skipped = ids.filter((id) => !inLibrary.has(id));
    if (body.book_ids === undefined) return Response.json({ data: rows[0] ?? { shelf_id: shelfId, book_id: ids[0] }, added }, { status: 201 });
    return Response.json({ data: rows, added, skipped }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/shelves/[id]/books
 *
 * Take books off a shelf. Body: { book_id } or { book_ids: [...] } (up to 100).
 */
export async function DELETE(request, { params }) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { id: shelfId } = await params;
    const body = await readJson(request);
    const ids = requireBookIds(body);

    await requireShelf(supabase, userId, shelfId);

    const { error } = await supabase
      .from('shelf_books')
      .delete()
      .eq('shelf_id', shelfId)
      .in('book_id', ids);
    if (error) throw error;

    return Response.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
