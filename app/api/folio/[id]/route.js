import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags } from '@/lib/book-tags';
import { fetchNearbyBooks } from '@/lib/constellation';
import { mergeThreads, pickThreads } from '@/lib/folio';
import { ApiError } from '@/lib/http';
import { tagsByBook } from '@/lib/tags';
import { requireUuid } from '@/lib/validate';

/**
 * GET /api/folio/[id]
 *
 * Everything one book's page needs, in a single request:
 *  - `book`: the full catalogue entry
 *  - `entry`: the reader's library row for it, or null if it is not shelved
 *  - `inscriptions`: what they wrote about it, newest first
 *  - `sessions`: their last few reading sessions
 *  - `shelves`: all their shelves, each with `has_book`
 *  - `threads`: the books it is joined to: the reader's own ribbons, then the books it shares the most tags with
 *  - `tags`: its tags, [{ tag, source }], where source is "book" (a quick tag you can remove),
 *    "inscription" (only on an inscription) or "both"
 */
export async function GET(request, { params }) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { id } = await params;
    requireUuid(id, 'id');

    const [bookResult, entryResult, journalResult, sessionsResult, shelvesResult, threadsResult, quickTags] = await Promise.all([
      supabase.from('book_cache').select('*').eq('id', id).maybeSingle(),
      supabase.from('user_books').select('*').eq('user_id', userId).eq('book_id', id).maybeSingle(),
      supabase.from('journal_entries').select('*').eq('user_id', userId).eq('book_id', id).order('created_at', { ascending: false }),
      supabase
        .from('reading_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('book_id', id)
        .order('session_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(8),
      // Filtering the embedded rows keeps every shelf, with only this book in its list.
      supabase.from('shelves').select('id, name, shelf_books(book_id)').eq('user_id', userId).eq('shelf_books.book_id', id).order('created_at'),
      supabase
        .from('book_connections')
        .select('connection_type, label, weight, from_book_id, to_book_id, from_book:book_cache!from_book_id(id, title), to_book:book_cache!to_book_id(id, title)')
        .eq('user_id', userId)
        .eq('connection_type', 'manual')
        .or(`from_book_id.eq.${id},to_book_id.eq.${id}`),
      fetchBookTags(supabase, userId, { bookId: id }),
    ]);

    for (const result of [bookResult, entryResult, journalResult, sessionsResult, shelvesResult, threadsResult]) {
      if (result.error) throw result.error;
    }
    if (!bookResult.data) throw new ApiError(404, 'Book not found');

    const inscriptions = journalResult.data || [];
    const tags = [...(tagsByBook(quickTags, inscriptions).get(id) ?? [])].map(([tag, source]) => ({ tag, source }));
    // Threads from the tags are worked out, not stored.
    const nearby = await fetchNearbyBooks(supabase, userId, id, tags.map((t) => t.tag));

    return Response.json({
      book: bookResult.data,
      entry: entryResult.data,
      inscriptions,
      sessions: sessionsResult.data || [],
      shelves: (shelvesResult.data || []).map((s) => ({ id: s.id, name: s.name, has_book: (s.shelf_books || []).length > 0 })),
      threads: mergeThreads(pickThreads(threadsResult.data || [], id), nearby),
      tags,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
