import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags, setBookTags } from '@/lib/book-tags';
import { ApiError, readJson } from '@/lib/http';
import { normalizeTags, requireUuid } from '@/lib/validate';

/**
 * GET /api/book-tags?book_id=<id>
 *
 * The quick tags on one book (not the tags on its inscriptions).
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const bookId = requireUuid(new URL(request.url).searchParams.get('book_id'), 'book_id');
    const rows = await fetchBookTags(supabase, userId, { bookId });
    return Response.json({ data: rows.map((row) => row.tag) });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * PUT /api/book-tags
 *
 * Make a book's quick tags exactly this list. Body: { book_id, tags: [...] }.
 * The book must be in the library. The threads between books are updated.
 */
export async function PUT(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const body = await readJson(request);
    const bookId = requireUuid(body.book_id, 'book_id');
    const tags = normalizeTags(body.tags);

    const { count, error } = await supabase
      .from('user_books')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('book_id', bookId);
    if (error) throw error;
    if (!count) throw new ApiError(400, 'Add this book to your library before tagging it');

    await setBookTags(supabase, userId, bookId, tags);

    return Response.json({ data: { tags } });
  } catch (error) {
    return handleApiError(error);
  }
}
