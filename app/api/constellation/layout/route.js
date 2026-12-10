import { getAuthenticatedClients, ensureUser, handleApiError } from '@/lib/auth';
import { resetSkyLayout, saveSkyLayout } from '@/lib/constellation';
import { isMissingRelation } from '@/lib/db';
import { ApiError, readJson } from '@/lib/http';
import { cleanLayout } from '@/lib/sky';
import { isUuid } from '@/lib/validate';

const NEEDS_MIGRATION_006 =
  'Remembering the sky needs a database update first. Run supabase/migrations/006_sky_layout.sql in the Supabase SQL Editor (see docs/GO-LIVE.md).';

/**
 * PUT /api/constellation/layout
 *
 * Remember where the stars are. Body: { positions: { "<book id>": [x, y], ... } }
 * (up to 5,000 books). Replaces whatever was saved.
 */
export async function PUT(request) {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    const body = await readJson(request);

    const positions = cleanLayout(body.positions, isUuid);
    if (!positions) throw new ApiError(400, 'positions must be { "<book id>": [x, y] } with whole-number places');

    await ensureUser(userId, supabase);
    try {
      await saveSkyLayout(supabase, userId, positions);
    } catch (error) {
      if (isMissingRelation(error)) throw new ApiError(503, NEEDS_MIGRATION_006);
      throw error;
    }
    return Response.json({ saved: Object.keys(positions).length });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/constellation/layout
 *
 * Forget where the stars were: the next visit to the sky lays it out afresh.
 */
export async function DELETE() {
  try {
    const { userId, supabase } = await getAuthenticatedClients();
    try {
      await resetSkyLayout(supabase, userId);
    } catch (error) {
      if (isMissingRelation(error)) return Response.json({ success: true, note: 'Nothing was saved yet.' });
      throw error;
    }
    return Response.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
