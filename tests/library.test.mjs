import test from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY_PAGE, LIBRARY_SORTS, forgetMissingPlainText, libraryCounts, libraryPageQuery, loadLibrary, parseLibraryParams, tidyRows } from '../lib/library-query.js';

const SHELF = '11111111-1111-4111-8111-111111111111';
const parse = (qs) => parseLibraryParams(new URLSearchParams(qs));

/**
 * A stand-in for the Supabase query builder that writes down every call made on it.
 * `result` may be a function of the calls made on one query, to answer different queries differently.
 */
function recorder(result = { data: [], count: 0, error: null }) {
  const calls = [];
  const client = {
    from(table) {
      const mine = [['from', table]];
      calls.push(['from', table]);
      const builder = new Proxy({}, {
        get(_target, name) {
          if (name === 'then') return (resolve) => resolve(typeof result === 'function' ? result(mine) : result);
          return (...args) => {
            mine.push([String(name), ...args]);
            calls.push([String(name), ...args]);
            return builder;
          };
        },
      });
      return builder;
    },
  };
  return { client, calls };
}
const find = (calls, name) => calls.filter((c) => c[0] === name).map((c) => c.slice(1));
const usesPlainText = (mine) => mine.some(([name, column]) => name === 'ilike' && column === 'book.search_text');

test('the library asks for the most recently touched books first, 200 at a time, unless told otherwise', () => {
  const params = parse('');
  assert.deepEqual({ status: params.status, shelf: params.shelf, words: params.words, sort: params.sort, limit: params.limit, offset: params.offset }, { status: null, shelf: null, words: [], sort: 'recent', limit: 200, offset: 0 });
  assert.equal(LIBRARY_PAGE, 60);
});

test('bad requests are refused, not guessed at', () => {
  for (const qs of ['sort=popular', 'status=finished', 'shelf=nope', 'book_id=1', 'limit=0', 'limit=501', 'offset=-1', `q=${'x'.repeat(101)}`]) {
    assert.throws(() => parse(qs), (e) => e.status === 400, qs);
  }
});

test('the words of a search are cleaned for the filter and capped', () => {
  assert.deepEqual(parse('q=%20the%20%22secret%22%20history%25,(').words, ['the', 'secret', 'history']);
  assert.equal(parse('q=a b c d e f g h').words.length, 6);
  assert.deepEqual(parse('q=%25_').words, []);
});

test('the words are also kept without capitals and accents, for the saved plain text', () => {
  const params = parse(`q=${encodeURIComponent('Brontë García')}`);
  assert.deepEqual(params.words, ['Brontë', 'García']);
  assert.deepEqual(params.plainWords, ['bronte', 'garcia']);
  assert.deepEqual(parse("q=o'brien").plainWords, ['obrien']);
});

test('every order on offer is one the server knows, and ties are broken by id', () => {
  for (const { id } of LIBRARY_SORTS) assert.equal(parse(`sort=${id}`).sort, id);
  const { client, calls } = recorder();
  libraryPageQuery(client, 'u1', parse('sort=title&offset=60&limit=60'));
  const orders = find(calls, 'order');
  assert.deepEqual(orders[0], ['book(title)', { ascending: true, nullsFirst: undefined }]);
  assert.deepEqual(orders[1], ['id']);
  assert.deepEqual(find(calls, 'range'), [[60, 119]]);
});

test('books without a rating or a date go last, however the order runs', () => {
  for (const sort of ['rating', 'finished', 'pages', 'author']) {
    const { client, calls } = recorder();
    libraryPageQuery(client, 'u1', parse(`sort=${sort}`));
    assert.equal(find(calls, 'order')[0][1].nullsFirst, false, sort);
  }
});

test('a plain page of the library only ever reads the reader’s own rows', () => {
  const { client, calls } = recorder();
  libraryPageQuery(client, 'u1', parse('status=read'));
  assert.deepEqual(find(calls, 'from'), [['user_books']]);
  assert.deepEqual(find(calls, 'eq'), [['user_id', 'u1'], ['status', 'read']]);
  assert.equal(find(calls, 'or').length, 0);
  assert.equal(find(calls, 'ilike').length, 0);
  assert.match(find(calls, 'select')[0][0], /book:book_cache!inner\(id, title, author, cover_url, pages, genres, publication_date\)$/);
  assert.deepEqual(find(calls, 'select')[0][1], { count: 'exact' });
});

test('a shelf filters through the book, and each word has to be in the plain text of the title and the author', () => {
  const { client, calls } = recorder();
  libraryPageQuery(client, 'u1', parse(`shelf=${SHELF}&q=Dune+Herbert`));
  assert.ok(find(calls, 'eq').some(([k, v]) => k === 'book.shelf_books.shelf_id' && v === SHELF));
  assert.deepEqual(find(calls, 'ilike'), [['book.search_text', '%dune%'], ['book.search_text', '%herbert%']]);
  assert.match(find(calls, 'select')[0][0], /shelf_books!inner\(shelf_id\)/);
});

test('without the plain text, the title and the author are matched as written', () => {
  const { client, calls } = recorder();
  libraryPageQuery(client, 'u1', parse('q=dune+herbert'), { searchText: false });
  assert.deepEqual(find(calls, 'or'), [
    ['title.ilike.%dune%,author.ilike.%dune%', { referencedTable: 'book' }],
    ['title.ilike.%herbert%,author.ilike.%herbert%', { referencedTable: 'book' }],
  ]);
  assert.equal(find(calls, 'ilike').length, 0);
});

test('counts follow the shelf and the search but not the status, and skip the join when nothing needs it', async () => {
  const filtered = recorder({ data: null, count: 4, error: null });
  const counts = await libraryCounts(filtered.client, 'u1', parse(`status=read&q=dune`));
  assert.deepEqual(counts, { all: 20, want: 4, reading: 4, read: 4, paused: 4, dnf: 4 });
  const statuses = find(filtered.calls, 'eq').filter(([k]) => k === 'status').map(([, v]) => v);
  assert.deepEqual(statuses, ['want', 'reading', 'read', 'paused', 'dnf']);
  assert.ok(find(filtered.calls, 'select').every(([cols, options]) => /!inner/.test(cols) && options.head === true));
  assert.equal(find(filtered.calls, 'ilike').length, 5, 'each of the five counts applies the search');

  const plain = recorder({ data: null, count: 2, error: null });
  await libraryCounts(plain.client, 'u1', parse(''));
  assert.ok(find(plain.calls, 'select').every(([cols]) => cols === 'id'));

  const failing = recorder({ data: null, count: null, error: { code: 'XX', message: 'boom' } });
  await assert.rejects(() => libraryCounts(failing.client, 'u1', parse('')), (e) => e.code === 'XX');
});

test('a search falls back to the title and author as written when the database has no plain text, and remembers that for a while', async () => {
  forgetMissingPlainText();
  // The page query says what is wrong; a count-only request gets no body back, so its error has no code (as on the real database).
  const answer = (mine) => {
    if (!usesPlainText(mine)) return { data: [{ id: 'r1' }], count: 1, error: null };
    const countOnly = mine.some(([name, , options]) => name === 'select' && options?.head);
    return { data: null, count: null, error: countOnly ? { message: '' } : { code: '42703', message: 'column book_cache.search_text does not exist' } };
  };

  const first = recorder(answer);
  const { list, counts } = await loadLibrary(first.client, 'u1', parse('q=bronte'), true);
  assert.deepEqual(list.data, [{ id: 'r1' }]);
  assert.equal(counts.all, 5);
  assert.ok(find(first.calls, 'ilike').length > 0, 'the plain text was tried first');
  assert.ok(find(first.calls, 'or').length > 0, 'then the words as written');

  const second = recorder(answer);
  await loadLibrary(second.client, 'u1', parse('q=bronte'));
  assert.equal(find(second.calls, 'ilike').length, 0, 'the second search does not try the plain text again');

  forgetMissingPlainText();
  const third = recorder(answer);
  await loadLibrary(third.client, 'u1', parse('q=bronte'));
  assert.ok(find(third.calls, 'ilike').length > 0, 'once forgotten, it is tried again (the migration may have been run since)');
  forgetMissingPlainText();
});

test('with the plain text there is one query, and an error that is not about a missing column is not hidden', async () => {
  forgetMissingPlainText();
  const fine = recorder({ data: [], count: 0, error: null });
  await loadLibrary(fine.client, 'u1', parse('q=bronte'));
  assert.equal(find(fine.calls, 'from').length, 1);
  assert.equal(find(fine.calls, 'or').length, 0);

  const broken = recorder({ data: null, count: null, error: { code: 'XX', message: 'boom' } });
  await assert.rejects(() => loadLibrary(broken.client, 'u1', parse('q=bronte')), (e) => e.code === 'XX');

  // No search words: never anything to fall back from.
  const noWords = recorder({ data: [], count: 0, error: { code: '42703', message: 'some other missing column' } });
  await assert.rejects(() => loadLibrary(noWords.client, 'u1', parse('')), (e) => e.code === '42703');
  forgetMissingPlainText();
});

test('the join that only filters by shelf is not sent on to the page', () => {
  const rows = tidyRows([{ id: 1, book: { id: 'b', title: 'T', shelf_books: [{ shelf_id: SHELF }] } }, { id: 2, book: { id: 'c', title: 'U' } }, { id: 3, book: null }]);
  assert.deepEqual(rows[0].book, { id: 'b', title: 'T' });
  assert.deepEqual(rows[1].book, { id: 'c', title: 'U' });
  assert.equal(rows[2].book, null);
  assert.deepEqual(tidyRows(null), []);
});
