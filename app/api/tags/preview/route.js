import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags } from '@/lib/book-tags';
import { fetchAll } from '@/lib/db';
import { booksSharing, tagsByBook } from '@/lib/tags';
import { isUuid, normalizeTags } from '@/lib/validate';

/**
 * GET /api/tags/preview?tags=a,b&book_id=<id>
 *
 * Which other books in the library already carry any of these tags, and which
 * ones: the "these tags will join this book to ..." hint, answered by the
 * server so the page does not have to hold the whole constellation.
 * Returns { data: [{ id, title, shared: [...] }] }, best match first.
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);

    // A tag with a comma or a brace in it cannot go through a list filter. It is only a hint, so skip those.
    const tags = normalizeTags((searchParams.get('tags') || '').split(',').filter(Boolean).slice(0, 20)).filter((t) => !/[{}"\\]/.test(t));
    const bookId = isUuid(searchParams.get('book_id')) ? searchParams.get('book_id') : undefined;
    if (tags.length === 0) return Response.json({ data: [] });

    const [quick, journal] = await Promise.all([
      fetchBookTags(supabase, userId),
      fetchAll(() => supabase.from('journal_entries').select('book_id, tags').eq('user_id', userId).overlaps('tags', tags).order('id')),
    ]);
    const wanted = new Set(tags);
    const found = booksSharing(tagsByBook(quick.filter((row) => wanted.has(row.tag)), journal), tags, bookId, 8);
    if (found.length === 0) return Response.json({ data: [] });

    // Keep only books still on the shelves, and give them their titles.
    const { data, error } = await supabase
      .from('user_books')
      .select('book_id, book:book_cache(title)')
      .eq('user_id', userId)
      .in('book_id', found.map((f) => f.id));
    if (error) throw error;
    const titles = new Map((data || []).filter((row) => row.book).map((row) => [row.book_id, row.book.title]));

    return Response.json({
      data: found.filter((f) => titles.has(f.id)).slice(0, 5).map((f) => ({ id: f.id, title: titles.get(f.id), shared: f.shared })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
