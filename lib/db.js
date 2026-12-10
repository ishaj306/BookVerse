// @ts-check
/**
 * Small helpers for talking to Supabase from the API routes.
 */

const PAGE = 1000;

/**
 * Split a list into chunks of at most `size` (for `.in()` queries, whose list
 * of ids goes in the URL and must stay short).
 *
 * @template T
 * @param {T[]} list
 * @param {number} size
 * @returns {T[][]}
 */
export function chunk(list, size) {
  /** @type {T[][]} */
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Run an `.in()`-style query for a long list of ids, a few at a time, and put
 * the answers together.
 *
 * @param {string[]} ids
 * @param {(part: string[]) => PromiseLike<{ data: any[] | null, error: any }>} makeQuery
 * @param {number} [size]
 * @returns {Promise<any[]>}
 */
export async function fetchInChunks(ids, makeQuery, size = 80) {
  const rows = [];
  for (const part of chunk(ids, size)) {
    const { data, error } = await makeQuery(part);
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

/**
 * Read every row of a query, a page at a time. One response from the database
 * is capped (1,000 rows on Supabase), so a plain `select` silently drops the rest
 * of a big table.
 *
 * @param {() => { range: (from: number, to: number) => PromiseLike<{ data: any[] | null, error: any }> }} makeQuery
 *        builds a fresh query each time (so the page range can be added to it)
 * @returns {Promise<any[]>}
 */
export async function fetchAll(makeQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await makeQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * Is this the database saying a table, a column or a function is not there?
 * Used so the app keeps working, without a feature, when a migration has been
 * deployed with the code but not run yet.
 *
 * @param {{ code?: string, message?: string } | null | undefined} error
 */
export function isMissingRelation(error) {
  if (!error) return false;
  // 42P01 undefined_table, 42703 undefined_column, 42883 undefined_function;
  // PGRST200/204/205/202 are PostgREST's "not in the schema cache" (relationship, column, table, function).
  return ['42P01', '42703', '42883', 'PGRST205', 'PGRST200', 'PGRST204', 'PGRST202'].includes(String(error.code));
}
