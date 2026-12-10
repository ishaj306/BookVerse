import { getAuthenticatedClients, handleApiError } from '@/lib/auth';
import { buildExport, chunk, exportFileName } from '@/lib/export';
import { rateLimit } from '@/lib/http';

export const maxDuration = 30;

const PAGE = 1000;

/** Read every row of a query, a page at a time (the database caps one response). */
async function fetchAll(makeQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await makeQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * GET /api/export
 *
 * Everything held about the signed-in reader, as one JSON file: profile,
 * library, inscriptions, reading sessions, shelves, threads and goals.
 */
export async function GET() {
  try {
    const { userId, supabase, serviceClient } = await getAuthenticatedClients();
    rateLimit(`export:${userId}`, 5, 60 * 60_000);

    const [profile, library, journal, sessions, shelves, connections, goals] = await Promise.all([
      supabase.from('users').select('*').eq('id', userId).maybeSingle().then(({ data, error }) => {
        if (error) throw error;
        return data;
      }),
      fetchAll(() => supabase.from('user_books').select('*').eq('user_id', userId).order('created_at').order('id')),
      fetchAll(() => supabase.from('journal_entries').select('*').eq('user_id', userId).order('created_at').order('id')),
      fetchAll(() => supabase.from('reading_sessions').select('*').eq('user_id', userId).order('session_date').order('id')),
      fetchAll(() => supabase.from('shelves').select('*, shelf_books(book_id, added_at)').eq('user_id', userId).order('created_at').order('id')),
      fetchAll(() => supabase.from('book_connections').select('*').eq('user_id', userId).eq('connection_type', 'manual').order('created_at').order('id')),
      fetchAll(() => supabase.from('goals').select('*').eq('user_id', userId).order('year').order('id')),
    ]);

    // Name the books, so the file reads without a database.
    const ids = new Set();
    for (const row of [...library, ...journal, ...sessions]) ids.add(row.book_id);
    for (const shelf of shelves) for (const sb of shelf.shelf_books || []) ids.add(sb.book_id);
    for (const c of connections) {
      ids.add(c.from_book_id);
      ids.add(c.to_book_id);
    }

    const books = new Map();
    for (const part of chunk([...ids], 100)) {
      const { data, error } = await serviceClient.from('book_cache').select('id, title, author, isbn').in('id', part);
      if (error) throw error;
      for (const b of data || []) books.set(b.id, b);
    }

    const now = new Date();
    const body = buildExport({ profile, library, journal, sessions, shelves, connections, goals }, books, now);
    return new Response(JSON.stringify(body, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFileName(now)}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
