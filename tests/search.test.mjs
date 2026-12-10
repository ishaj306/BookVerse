import test from 'node:test';
import assert from 'node:assert/strict';
import { addBatch, authorKey, isbnFrom, isStrongMatch, plain, preferredLanguage, rankBooks, sameTitle, scoreBook, titleKey, workKey } from '../lib/search-rank.js';
import { editionLine, yearOf } from '../lib/editions.js';

const dune = { id: 'dune', title: 'Dune', author: 'Frank Herbert', cover_url: 'https://c/dune.jpg', pages: 612, description: 'Arrakis.', popularity: 5000, language: 'en' };

test('plain() drops accents, punctuation and case but keeps every script', () => {
  assert.equal(plain('Brontë, Charlotte'), 'bronte charlotte');
  assert.equal(plain("Don't Look Now & Other Stories"), 'dont look now and other stories');
  assert.equal(plain('  村上春樹 — ノルウェイの森 '), '村上春樹 ノルウェイの森');
  assert.equal(plain(null), '');
});

test('editions of one book share a key; different books and authors do not', () => {
  assert.equal(titleKey('Dune (Dune Chronicles, #1)'), 'dune');
  assert.equal(titleKey('Dune: Deluxe Edition'), 'dune');
  assert.equal(titleKey('Circe: A Novel'), 'circe');
  assert.equal(titleKey('The Secret History'), 'secret history');
  assert.equal(titleKey('Pride & Prejudice'), titleKey('Pride and Prejudice'));
  // A subtitle that names a different book must not be thrown away.
  assert.notEqual(titleKey('Star Wars: Thrawn'), titleKey('Star Wars: Heir to the Empire'));

  assert.equal(authorKey('Daphne du Maurier, Someone Else'), 'maurier');
  assert.equal(authorKey('Martin Luther King Jr.'), 'king');
  assert.equal(authorKey('Brontë, Charlotte'), 'bronte');
  assert.equal(authorKey(null), '');

  assert.equal(workKey({ title: 'Beloved', author: 'Toni Morrison' }), workKey({ title: 'beloved (Vintage)', author: 'Toni Morrison' }));
  assert.notEqual(workKey({ title: 'Beloved', author: 'Toni Morrison' }), workKey({ title: 'Beloved', author: 'Someone Else' }));
  assert.notEqual(workKey({ id: 'a', title: '' }), workKey({ id: 'b', title: '' }), 'books with no title never merge');
});

test('a looked-up book must be the one asked for: a subtitle may be missing, a different one may not', () => {
  assert.equal(sameTitle('Dune (Dune Chronicles, #1)', 'Dune'), true);
  assert.equal(sameTitle('The Hobbit, or There and Back Again', 'The Hobbit'), true);
  assert.equal(sameTitle('Circe', 'Circe: A Novel'), true);
  assert.equal(sameTitle('Dune', 'Dune Messiah'), false);
  assert.equal(sameTitle('Star Wars: Thrawn', 'Star Wars: Heir to the Empire'), false);
  assert.equal(sameTitle('Star Wars: Thrawn', 'Star Wars'), true);
  assert.equal(sameTitle('', 'Dune'), false);
  assert.equal(sameTitle('Pride & Prejudice', 'Pride and Prejudice'), true);
});

test('a whole-title match beats a partial one, and an exact author search lifts that author', () => {
  const messiah = { id: 'm', title: 'Dune Messiah', author: 'Frank Herbert' };
  const children = { id: 'c', title: 'Children of Dune', author: 'Frank Herbert' };
  const order = rankBooks([children, messiah, { ...dune, id: 'd' }], 'dune').map((b) => b.id);
  assert.deepEqual(order, ['d', 'm', 'c']);

  const byAuthor = rankBooks(
    [{ id: 'x', title: 'Miller’s Valley', author: 'Anna Quindlen' }, { id: 'y', title: 'Circe', author: 'Madeline Miller' }, { id: 'z', title: 'Song of Achilles', author: 'Madeline Miller' }],
    'madeline miller'
  ).map((b) => b.id);
  assert.deepEqual(byAuthor.slice(0, 2).sort(), ['y', 'z']);
  assert.equal(byAuthor[2], 'x');
});

test('a title the search names in full beats one with extra words', () => {
  const box = { id: 'box', title: 'Frank Herbert’s Dune Saga Collection: Books 1 - 6', author: 'Frank Herbert', cover_url: 'u', pages: 3000 };
  const plainDune = { id: 'dune', title: 'Dune', author: 'Frank Herbert' };
  assert.equal(rankBooks([box, plainDune], 'dune frank herbert')[0].id, 'dune');
});

test('lookalikes are dropped once a few books really have the words, and kept when nothing else is there', () => {
  const real = ['Dune', 'Dune Messiah', 'Children of Dune'].map((title, i) => ({ id: `r${i}`, title, author: 'Frank Herbert' }));
  const lookalike = { id: 'x', title: 'Rebecca', author: 'Daphne du Maurier', cover_url: 'u', pages: 380, popularity: 9000 };
  assert.deepEqual(rankBooks([lookalike, ...real], 'dune').map((b) => b.id).sort(), ['r0', 'r1', 'r2']);
  assert.deepEqual(rankBooks([lookalike, real[0]], 'dune').map((b) => b.id).sort(), ['r0', 'x']);
  assert.deepEqual(rankBooks([{ id: 'f', title: 'Frankenstein', author: 'Mary Shelley' }], 'frankenstien').map((b) => b.id), ['f']);
});

test('words of a search may be split between the title and the author', () => {
  const both = scoreBook({ title: 'Dune', author: 'Frank Herbert' }, 'dune herbert');
  const titleOnly = scoreBook({ title: 'Dune', author: 'Someone' }, 'dune herbert');
  assert.ok(both > titleOnly);
  assert.equal(isStrongMatch({ title: 'Dune', author: 'Frank Herbert' }, 'dune herbert'), true);
  assert.equal(isStrongMatch({ title: 'Dune', author: 'Frank Herbert' }, 'dune asimov'), false);
  assert.equal(isStrongMatch({ title: 'Dune' }, '   '), false);
});

test('a cover, a page count and many ratings break ties', () => {
  const bare = { id: 'bare', title: 'Rebecca', author: 'Daphne du Maurier' };
  const rich = { id: 'rich', title: 'Rebecca', author: 'Daphne du Maurier', cover_url: 'u', pages: 380, popularity: 900 };
  assert.ok(scoreBook(rich, 'rebecca') > scoreBook(bare, 'rebecca'));
});

test('study guides and summaries sink, unless the search asks for one', () => {
  const guide = { id: 'g', title: 'Summary of Dune', author: 'Instaread' };
  const real = { id: 'r', title: 'Dune', author: 'Frank Herbert' };
  assert.deepEqual(rankBooks([guide, real], 'dune').map((b) => b.id), ['r', 'g']);
  assert.ok(scoreBook(guide, 'dune summary of') > scoreBook(guide, 'dune') + 5, 'asked for: no penalty');
  assert.ok(scoreBook({ title: 'Summary Justice', author: 'Someone' }, 'summary justice') > 8, 'a real title that contains the word is left alone');
});

test('books in another language than the reader’s sink a little, never out of sight', () => {
  const french = { id: 'fr', title: 'Dune', author: 'Frank Herbert', language: 'fr' };
  const english = { id: 'en', title: 'Dune', author: 'Frank Herbert', language: 'en' };
  assert.equal(rankBooks([french, english], 'dune', { lang: 'en' })[0].id, 'en');
  const both = rankBooks([french, english], 'dune', { lang: 'fr' });
  assert.equal(both[0].id, 'fr');
  // No preference, no penalty: the first one found stays first.
  assert.equal(rankBooks([french, english], 'dune')[0].id, 'fr');
});

test('an ISBN typed whole puts that book first, in either spelling', () => {
  const a = { id: 'a', title: 'Dune', author: 'Frank Herbert', isbn: '9780441172719' };
  const b = { id: 'b', title: 'Dune', author: 'Brian Herbert', isbn: '9780000000000' };
  assert.equal(rankBooks([b, a], '978-0-441-17271-9')[0].id, 'a');
  assert.equal(isbnFrom('978-0-441-17271-9'), '9780441172719');
  assert.equal(isbnFrom('0-441-17271-X'), '044117271x');
  assert.equal(isbnFrom('dune 1965'), null);
});

test('editions of one book fold into the best one, and say what is different', () => {
  const books = [
    { id: 'old', title: 'Dune (Penguin Classics)', author: 'Frank Herbert', publisher: 'Penguin', publication_date: '2003-01-01', pages: 400, language: 'en' },
    { ...dune, publisher: 'Ace', publication_date: '2005-01-01' },
    { id: 'es', title: 'Dune: Deluxe Edition', author: 'Frank Herbert', publisher: 'Debolsillo', language: 'es', pages: 700 },
    { id: 'other', title: 'Dune Messiah', author: 'Frank Herbert' },
  ];
  const ranked = rankBooks(books, 'dune', { lang: 'en' });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'dune', 'the edition with a cover and ratings is the one shown');
  assert.equal(ranked[0].edition_count, 3);
  assert.deepEqual(ranked[0].editions.map((e) => e.id).sort(), ['es', 'old']);
  assert.equal(ranked[0].editions.find((e) => e.id === 'es').publisher, 'Debolsillo');
  assert.equal(ranked[1].edition_count, 1);
  assert.deepEqual(ranked[1].editions, []);
});

test('a later batch goes under the first: repeats are dropped and other editions are counted on the card', () => {
  const first = rankBooks([dune, { id: 'm', title: 'Dune Messiah', author: 'Frank Herbert' }], 'dune');
  const second = rankBooks(
    [{ id: 'dune', title: 'Dune', author: 'Frank Herbert' }, { id: 'd2', title: 'Dune', author: 'Frank Herbert', publisher: 'Gollancz' }, { id: 'n', title: 'Children of Dune', author: 'Frank Herbert' }],
    'dune'
  );
  const all = addBatch(first, second);
  assert.deepEqual(all.map((b) => b.id), ['dune', 'm', 'n']);
  const card = all[0];
  assert.equal(card.edition_count, 2);
  assert.deepEqual(card.editions.map((e) => e.id), ['d2']);
  // Adding the same batch again changes nothing.
  assert.deepEqual(addBatch(all, second).map((b) => b.id), ['dune', 'm', 'n']);
  assert.equal(addBatch(all, second)[0].edition_count, 2);
});

test('the reader’s language comes from the Accept-Language header', () => {
  assert.equal(preferredLanguage('en-GB,en;q=0.9'), 'en');
  assert.equal(preferredLanguage('fr'), 'fr');
  assert.equal(preferredLanguage('*'), null);
  assert.equal(preferredLanguage(null), null);
});

test('an edition line lists only what is known, and never the year of a placeholder date', () => {
  assert.equal(editionLine({ publisher: 'Penguin Classics', publication_date: '2003-01-01', pages: 352, language: 'en' }), 'Penguin Classics · 2003 · 352 pages');
  assert.equal(editionLine({ publication_date: '1938-05-12' }), '1938');
  assert.equal(editionLine({}), '');
  assert.equal(editionLine({ pages: 0, publisher: '  ' }), '');
  const name = (code) => ({ es: 'Spanish', en: 'English' })[code];
  assert.equal(editionLine({ publisher: 'Debolsillo', language: 'es' }, { languageName: name, skipLanguage: 'en' }), 'Debolsillo · Spanish');
  assert.equal(editionLine({ publisher: 'Ace', language: 'en' }, { languageName: name, skipLanguage: 'en-GB' }), 'Ace', 'the reader’s own language goes unmentioned');
  assert.equal(editionLine({ publisher: 'A'.repeat(60) }).length, 40);
  assert.equal(yearOf('0000-01-01'), null);
  assert.equal(yearOf(null), null);
});
