/**
 * A small in-memory stand-in for the Supabase client: tables are arrays of rows, and the
 * filters the app uses (eq, in, overlaps, is, or on a column) work on them. Embedded books
 * (`book:book_cache(...)`) are simply a `book` property on the row. Enough to test the
 * server code's logic without a database.
 *
 * @param {Record<string, any[]>} tables
 * @param {{ missingTables?: string[], missingColumns?: Record<string, string[]> }} [options]
 *        tables or columns that "do not exist yet", as when a migration has not been run
 */
export function fakeSupabase(tables, { missingTables = [], missingColumns = {} } = {}) {
  const log = [];

  function from(name) {
    const state = { op: 'select', values: null, cols: '', head: false, count: false, limit: null, range: null, single: false, filters: [] };

    const api = {
      select(cols, options) {
        if (state.op === 'select') state.cols = String(cols ?? '');
        state.head = Boolean(options?.head);
        state.count = options?.count === 'exact';
        return api;
      },
      eq(column, value) { state.filters.push((row) => row[column] === value); return api; },
      in(column, values) { state.filters.push((row) => values.includes(row[column])); return api; },
      is(column, value) { state.filters.push((row) => (row[column] ?? null) === value); return api; },
      overlaps(column, values) { state.filters.push((row) => (row[column] || []).some((v) => values.includes(v))); return api; },
      order() { return api; },
      limit(n) { state.limit = n; return api; },
      range(from, to) { state.range = [from, to]; return api; },
      update(values) { state.op = 'update'; state.values = values; return api; },
      upsert(values, options) { state.op = 'upsert'; state.values = Array.isArray(values) ? values : [values]; state.conflict = String(options?.onConflict ?? 'id').split(','); return api; },
      delete() { state.op = 'delete'; return api; },
      maybeSingle() { state.single = true; return api; },
      then(resolve) { resolve(run()); },
    };

    function run() {
      log.push({ table: name, op: state.op, cols: state.cols });
      if (missingTables.includes(name)) return { data: null, error: { code: '42P01', message: `relation "${name}" does not exist` } };
      const gone = missingColumns[name] || [];
      const asked = state.op === 'update' ? Object.keys(state.values) : state.cols.split(/[,\s]+/);
      if (gone.some((column) => asked.includes(column))) return { data: null, error: { code: '42703', message: `column ${name}.${gone[0]} does not exist` } };

      const rows = (tables[name] ||= []);
      if (state.op === 'upsert') {
        // Rows with the same conflict columns are updated, the rest added with an id.
        const written = state.values.map((value) => {
          const same = rows.find((row) => state.conflict.every((column) => row[column] === value[column]));
          if (same) return Object.assign(same, value);
          const row = { id: `${name}-${rows.length + 1}`, ...value };
          rows.push(row);
          return row;
        });
        return { data: written, error: null };
      }
      const matched = rows.filter((row) => state.filters.every((test) => test(row)));
      if (state.op === 'update') {
        for (const row of matched) Object.assign(row, state.values);
        return { data: null, error: null };
      }
      if (state.op === 'delete') {
        tables[name] = rows.filter((row) => !matched.includes(row));
        return { data: null, error: null };
      }
      let out = matched;
      if (state.range) out = out.slice(state.range[0], state.range[1] + 1);
      if (state.limit !== null) out = out.slice(0, state.limit);
      if (state.head) return { data: null, count: matched.length, error: null };
      const result = { data: state.single ? out[0] ?? null : out, error: null };
      if (state.count) result.count = matched.length;
      return result;
    }
    return api;
  }

  return { from, tables, log };
}
