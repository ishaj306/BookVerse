import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchInChunks } from '@/lib/db';
import { searchBooksWithCache } from '@/lib/google-books';
import { ApiError, rateLimit } from '@/lib/http';
import { preferredLanguage } from '@/lib/search-rank';
import { optionalInt } from '@/lib/validate';

/**
 * GET /api/books/search?q=<query>[&after=<n>]
 *
 * Search for books in what is already saved, Google Books and Open Library at
 * once. The books come back ranked, with the editions of one book folded into
 * one result (`edition_count`, and the others' facts in `editions`).
 *
 * A search is answered in batches: the first has no `after`; if `next` is not
 * null there is more, and `next` goes back as `after`. Each book says whether it
 * is on the reader's shelves (`user_status`, and `owned_id`, the copy they have
 * when it is not the one shown), `source` says what answered, and `degraded` that
 * a catalogue did not answer and some books may be missing.
 */
export async function GET(request) {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);

    const query = (searchParams.get('q') || '').trim();
    if (query.length < 2) throw new ApiError(400, 'Query parameter "q" must be at least 2 characters');
    if (query.length > 200) throw new ApiError(400, 'Query is too long');

    const after = searchParams.has('after') ? optionalInt(searchParams.get('after'), 'after', { min: 0, max: 20 }) : null;

    rateLimit(`search:${userId}`, 30, 60_000);

    const result = await searchBooksWithCache(query, serviceClient, {
      after,
      lang: preferredLanguage(request.headers.get('accept-language')),
    });

    // Which of these (and of the other editions folded into them) are already on the reader's shelves,
    // so the page needs no copy of the whole library.
    const ids = result.books.flatMap((b) => [b.id, ...b.editions.map((e) => e.id)]).filter(Boolean);
    const statusById = new Map();
    if (ids.length > 0) {
      const rows = await fetchInChunks(ids, (part) => supabase.from('user_books').select('book_id, status').eq('user_id', userId).in('book_id', part));
      for (const row of rows) statusById.set(row.book_id, row.status);
    }

    return Response.json({
      ...result,
      books: result.books.map(({ description: _description, source_id: _sourceId, popularity: _popularity, ...book }) => {
        const owned = [book, ...book.editions].find((copy) => statusById.has(copy.id));
        return { ...book, user_status: owned ? statusById.get(owned.id) : null, owned_id: owned && owned.id !== book.id ? owned.id : null };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
