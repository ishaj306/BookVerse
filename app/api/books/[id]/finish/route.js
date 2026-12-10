import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags, setBookTags } from '@/lib/book-tags';
import { ApiError, readJson } from '@/lib/http';
import { normalizeTags, optionalDate, optionalRating, optionalText, requireUuid, resolveToday } from '@/lib/validate';

/**
 * POST /api/books/[id]/finish
 *
 * The end of a book, in one request. Body (all optional):
 *   { rating, finished_at, note, tags: [...], today }
 *
 * Marks the book read (on `finished_at`, or today), fills the progress to the
 * last page, saves the rating, writes `note` as an inscription, and adds
 * `tags` to the book's quick tags. The threads between books are updated.
 */
export async function POST(request, { params }) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { id } = await params;
    const bookId = requireUuid(id, 'id');
    const body = await readJson(request);

    const today = resolveToday(body.today);
    const finishedAt = optionalDate(body.finished_at, 'finished_at') || today;
    const rating = body.rating === undefined ? undefined : optionalRating(body.rating);
    const note = optionalText(body.note, 'note', 10000);
    const tags = normalizeTags(body.tags);

    const { data: entry, error } = await supabase
      .from('user_books')
      .select('id, progress, book:book_cache(pages)')
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .maybeSingle();
    if (error) throw error;
    if (!entry) throw new ApiError(400, 'Add this book to your library first');

    const updates = { status: 'read', finished_at: finishedAt };
    if (rating !== undefined) updates.rating = rating;
    const pages = entry.book?.pages;
    if (pages && Number(entry.progress || 0) < pages) updates.progress = pages;

    const { data: updated, error: updateError } = await supabase
      .from('user_books')
      .update(updates)
      .eq('id', entry.id)
      .eq('user_id', userId)
      .select()
      .single();
    if (updateError) throw updateError;

    if (note) {
      const { error: noteError } = await supabase
        .from('journal_entries')
        .insert({ user_id: userId, book_id: bookId, content: note, tags: [] });
      if (noteError) throw noteError;
    }

    if (tags.length > 0) {
      const have = (await fetchBookTags(supabase, userId, { bookId })).map((row) => row.tag);
      await setBookTags(supabase, userId, bookId, [...new Set([...have, ...tags])]);
    }

    return Response.json({ data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
