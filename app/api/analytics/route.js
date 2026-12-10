import { computeAnalytics } from '@/lib/analytics';
import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { optionalInt, resolveToday } from '@/lib/validate';

/**
 * GET /api/analytics?year=<year>&today=<YYYY-MM-DD>
 *
 * Reading analytics for the authenticated user: books/pages/time for the
 * year, monthly stats, activity heatmap, streaks, genre breakdown, goals, and
 * the books currently being read.
 *
 * Pass `today` as the reader's local date so streaks match their timezone.
 * Streaks are computed over all sessions, not just the requested year.
 */
export async function GET(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const { searchParams } = new URL(request.url);
    const today = resolveToday(searchParams.get('today'));
    const year = optionalInt(searchParams.get('year') ?? today.slice(0, 4), 'year', { min: 1900, max: 2200 });

    return Response.json(await computeAnalytics(supabase, userId, { year, today }));
  } catch (error) {
    return handleApiError(error);
  }
}
