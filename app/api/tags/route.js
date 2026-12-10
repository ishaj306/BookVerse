import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { fetchBookTags } from '@/lib/book-tags';
import { fetchAll } from '@/lib/db';
import { countTags, tagsByBook } from '@/lib/tags';
import { normalizeTag } from '@/lib/validate';

/**
 * GET /api/tags?q=<prefix>
 *
 * The reader's tags with how many books carry each, most used first: the quick
 * tags on books together with the tags on inscriptions. `q` filters by prefix
 * for autocomplete.
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);
    const prefix = normalizeTag(searchParams.get('q') || '');

    const [quick, journal] = await Promise.all([
      fetchBookTags(supabase, userId),
      fetchAll(() => supabase.from('journal_entries').select('book_id, tags').eq('user_id', userId).order('id')),
    ]);

    return Response.json({ data: countTags(tagsByBook(quick, journal), prefix) });
  } catch (error) {
    return handleApiError(error);
  }
}
