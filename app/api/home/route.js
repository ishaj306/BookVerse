import { computeAnalytics } from '@/lib/analytics';
import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchThreadsAmong } from '@/lib/constellation';
import { resolveToday } from '@/lib/validate';

/** How many books the sky on the home page shows. */
const STARS = 11;

/**
 * GET /api/home?today=<YYYY-MM-DD>
 *
 * Everything the signed-in home page needs, in one request:
 *  - `analytics`: the same numbers as /api/analytics (this year, streaks, goals, current reads)
 *  - `stars`: the most recently touched books, for the night sky
 *  - `edges`: the threads between just those stars (not the whole constellation)
 *  - `inscriptions`: the latest four, with the book's title attached
 *  - `upNext`: books on the want-to-read shelf, newest first, to start with a tap
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);
    const today = resolveToday(searchParams.get('today'));

    const [analytics, starsResult, inscriptionsResult, upNextResult] = await Promise.all([
      computeAnalytics(supabase, userId, { year: Number(today.slice(0, 4)), today }),
      supabase
        .from('user_books')
        .select('book_id, book:book_cache(id, title, genres)')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(STARS),
      supabase
        .from('journal_entries')
        .select('id, book_id, content, quote, page_number, tags, created_at, book:book_cache(title)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(4),
      supabase
        .from('user_books')
        .select('id, book_id, progress, started_at, book:book_cache(id, title, author, cover_url, pages)')
        .eq('user_id', userId)
        .eq('status', 'want')
        .order('updated_at', { ascending: false })
        .limit(4),
    ]);
    for (const result of [starsResult, inscriptionsResult, upNextResult]) {
      if (result.error) throw result.error;
    }

    const starRows = (starsResult.data || []).filter((row) => row.book);
    const stars = starRows.map((row) => ({ id: row.book_id, title: row.book.title }));
    // The threads among these few books, from their tags and the ribbons drawn between them.
    const edges = await fetchThreadsAmong(supabase, userId, starRows.map((row) => ({ id: row.book_id, genres: row.book.genres })));

    const inscriptions = (inscriptionsResult.data || []).map(({ book, ...entry }) => ({ ...entry, book_title: book?.title || null }));

    const upNext = (upNextResult.data || []).filter((row) => row.book);

    return Response.json({ analytics, stars, edges, inscriptions, upNext });
  } catch (error) {
    return handleApiError(error);
  }
}
