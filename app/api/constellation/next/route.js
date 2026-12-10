import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { loadSky } from '@/lib/constellation';
import { rateLimit } from '@/lib/http';
import { findBridgeBooks } from '@/lib/next-reads';

/**
 * GET /api/constellation/next
 *
 * "Next for your sky": books that would join two parts of the reader's sky that are
 * not joined yet (say, a lot of gothic and a lot of romance, little of both together).
 * Returns { suggestions: [{ id, title, author, cover_url, pages, publication_date,
 * genres, joins: [theme, theme] }], reason }, where `reason` explains an empty list:
 * "few" (too few books to see a gap), "none" or "offline" (the catalogue did not answer).
 *
 * Cached by the browser for fifteen minutes: the answer comes from Open Library.
 */
export async function GET() {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    rateLimit(`next-reads:${userId}`, 10, 60_000);

    const sky = await loadSky(supabase, userId);
    const result = await findBridgeBooks(sky.nodes, serviceClient);

    return Response.json(result, { headers: { 'Cache-Control': 'private, max-age=900' } });
  } catch (error) {
    return handleApiError(error);
  }
}
