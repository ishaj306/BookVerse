import { clerkClient } from '@clerk/nextjs/server';
import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { ApiError, rateLimit, readJson } from '@/lib/http';

/**
 * DELETE /api/account
 *
 * Deletes the signed-in reader completely: every row they own, then their
 * sign-in account. Body: { confirm: "delete" }, so a stray request cannot do it.
 *
 * Every user-owned table references users(id) with ON DELETE CASCADE, so
 * deleting the one `users` row removes the library, inscriptions, sessions,
 * shelves, threads and goals with it. The data goes first: if removing the
 * sign-in account then fails, nothing personal is left behind, and trying
 * again finishes the job.
 */
export async function DELETE(request) {
  try {
    const { userId, serviceClient } = await getAuthenticatedClients();
    rateLimit(`account-delete:${userId}`, 5, 60 * 60_000);

    const body = await readJson(request);
    if (body.confirm !== 'delete') throw new ApiError(400, 'Send { "confirm": "delete" } to delete your account');

    const { error } = await serviceClient.from('users').delete().eq('id', userId);
    if (error) throw error;

    try {
      const clerk = await clerkClient();
      await clerk.users.deleteUser(userId);
    } catch (clerkError) {
      console.error('Clerk user deletion failed:', clerkError);
      throw new ApiError(502, 'Your data was deleted, but your sign-in account could not be removed just now. Please try again.');
    }

    return Response.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
