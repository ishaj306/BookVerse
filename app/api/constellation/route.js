import { after } from 'next/server';
import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { getConstellationGraph, purgeStoredThreads } from '@/lib/constellation';

/**
 * GET /api/constellation
 *
 * What the sky page needs: { nodes, manual, topTags, layout }.
 *  - `nodes`: every book in the library, with its tags, genres, status and dates
 *  - `manual`: the ribbons the reader drew between books
 *  - `layout`: where each star was last placed ({ bookId: [x, y] }), or null
 *
 * Threads between books that share a tag or a genre are not sent or stored; the
 * page works them out from the tags (`deriveEdges` in lib/sky.js).
 */
export async function GET() {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const graph = await getConstellationGraph(supabase, userId);

    // An older version stored a thread for every pair of books sharing a tag. They are not read any more; clear them away.
    after(() => purgeStoredThreads(supabase, userId));

    return Response.json(graph);
  } catch (error) {
    return handleApiError(error);
  }
}
