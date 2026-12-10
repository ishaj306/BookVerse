import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags } from '@/lib/book-tags';
import { fetchAll, fetchInChunks } from '@/lib/db';
import { ApiError } from '@/lib/http';
import { normalizeTag } from '@/lib/validate';

/** Decode a path segment without throwing on a stray "%". */
function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * GET /api/tag/[tag]
 *
 * One tag's thread: the books that carry it (as a quick tag or on one of their
 * inscriptions), the inscriptions that mention it, and the tags that most often
 * appear alongside it.
 *
 * Returns { tag, books: [library entries], inscriptions: [...], related: [{ tag, count }] }.
 */
export async function GET(request, { params }) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const tag = normalizeTag(decode((await params).tag));
    if (!tag) throw new ApiError(400, 'A tag is required');

    const [quick, inscriptions] = await Promise.all([
      fetchBookTags(supabase, userId),
      fetchAll(() =>
        supabase
          .from('journal_entries')
          .select('id, book_id, content, quote, page_number, tags, created_at, book:book_cache(id, title, author, cover_url)')
          .eq('user_id', userId)
          .contains('tags', [tag])
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
      ),
    ]);

    const ids = new Set([...quick.filter((row) => row.tag === tag).map((row) => row.book_id), ...inscriptions.map((e) => e.book_id)]);

    // Only books still on the shelves count, newest first.
    const library = ids.size
      ? await fetchInChunks([...ids], (part) =>
          supabase
            .from('user_books')
            .select('id, book_id, status, rating, progress, updated_at, book:book_cache(id, title, author, cover_url, pages, genres)')
            .eq('user_id', userId)
            .in('book_id', part)
        )
      : [];
    const books = library.filter((row) => row.book).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    const onShelves = new Set(books.map((row) => row.book_id));

    // The other tags those books carry.
    const counts = new Map();
    const bump = (other, bookId) => {
      if (other === tag || !onShelves.has(bookId)) return;
      counts.set(other, (counts.get(other) || new Set()).add(bookId));
    };
    for (const row of quick) bump(row.tag, row.book_id);
    for (const entry of inscriptions) for (const other of entry.tags || []) bump(normalizeTag(other), entry.book_id);
    const related = [...counts]
      .map(([name, set]) => ({ tag: name, count: set.size }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
      .slice(0, 10);

    return Response.json({ tag, books, inscriptions: inscriptions.filter((e) => onShelves.has(e.book_id)).slice(0, 60), related });
  } catch (error) {
    return handleApiError(error);
  }
}
