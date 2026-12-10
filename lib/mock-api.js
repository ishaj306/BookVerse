/**
 * DEVELOPMENT ONLY. Sample data so every signed-in screen can be reviewed
 * (and tested at phone sizes) without signing in or touching Supabase.
 *
 * It is switched on by visiting /mock, which sets a `bv_mock` cookie.
 * `lib/client-api.js` only imports this file when NODE_ENV is not
 * "production", so it is never part of a production bundle.
 */

import { bridgePairs } from './bridges.js';
import { mergeThreads } from './folio.js';
import { plain, rankBooks } from './search-rank.js';
import { allThreads, deriveEdges, nearestBooks } from './sky.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const book = (id, title, author, pages, genres, year, description, publisher = null, language = 'en') => ({
  id, source_id: id, title, author, pages, genres, description, isbn: null, cover_url: null, publication_date: `${year}-01-01`, publisher, language,
});

const BOOKS = [
  book('b01', 'Rebecca', 'Daphne du Maurier', 380, ['gothic', 'fiction'], 1938, 'A young woman marries a wealthy widower and arrives at Manderley, where the memory of his first wife still shapes every room.'),
  book('b02', 'Circe', 'Madeline Miller', 393, ['mythology', 'fantasy'], 2018, 'The daughter of a Titan is banished to an island, where she learns witchcraft and finds her own voice.'),
  book('b03', 'Jane Eyre', 'Charlotte Brontë', 532, ['classics', 'gothic', 'romance'], 1847, 'An orphan becomes a governess at Thornfield Hall and discovers its secret.'),
  book('b04', 'Piranesi', 'Susanna Clarke', 272, ['fantasy', 'literary'], 2020, 'A man lives in an endless house of statues and tides, keeping careful journals.'),
  book('b05', 'Little Women', 'Louisa May Alcott', 449, ['classics'], 1868, 'Four sisters grow up in New England during the Civil War.'),
  book('b06', 'The Bell Jar', 'Sylvia Plath', 288, ['classics', 'literary'], 1963, 'A brilliant young woman slips into depression during a summer in New York.'),
  book('b07', 'Wuthering Heights', 'Emily Brontë', 416, ['gothic', 'classics'], 1847, 'A foundling and the daughter of the house share a love that destroys them both.'),
  book('b08', 'The Song of Achilles', 'Madeline Miller', 378, ['mythology', 'romance'], 2011, 'Patroclus and Achilles, from boyhood to the walls of Troy.'),
  book('b09', 'The Secret History', 'Donna Tartt', 559, ['dark academia', 'literary'], 1992, 'A circle of classics students at a Vermont college and the murder that binds them.'),
  book('b10', 'Norwegian Wood', 'Haruki Murakami', 296, ['literary'], 1987, 'A student in 1960s Tokyo is haunted by the memory of a lost friend.'),
  book('b11', 'Pride and Prejudice', 'Jane Austen', 432, ['classics', 'romance'], 1813, 'Elizabeth Bennet and Mr Darcy, and the cost of first impressions.'),
  book('b12', 'A Little Life', 'Hanya Yanagihara', 720, ['literary'], 2015, 'Four friends in New York and the long shadow of the past.'),
  book('b13', 'My Cousin Rachel', 'Daphne du Maurier', 352, ['gothic'], 1951, 'Did she or did she not? A young man falls for his cousin’s widow.'),
  book('b14', 'Persuasion', 'Jane Austen', 249, ['classics', 'romance'], 1817, 'A second chance, eight years too late.'),
];

const EXTRA = [
  book('x01', 'The Picture of Dorian Gray', 'Oscar Wilde', 254, ['gothic', 'classics'], 1890, ''),
  book('x02', 'Mexican Gothic', 'Silvia Moreno-Garcia', 301, ['gothic', 'horror'], 2020, ''),
  book('x03', 'The Night Circus', 'Erin Morgenstern', 387, ['fantasy', 'romance'], 2011, ''),
  book('x04', 'Giovanni’s Room', 'James Baldwin', 169, ['literary'], 1956, ''),
  book('x05', 'The Bloody Chamber', 'Angela Carter', 126, ['gothic', 'fairy tales'], 1979, ''),
  book('x06', 'Frankenstein', 'Mary Shelley', 280, ['gothic', 'classics'], 1818, ''),
  book('x07', 'Beloved', 'Toni Morrison', 324, ['literary', 'classics'], 1987, ''),
  book('x08', 'The Goldfinch', 'Donna Tartt', 771, ['literary'], 2013, ''),
  book('x09', 'Daisy Jones & The Six', 'Taylor Jenkins Reid', 368, ['fiction'], 2019, ''),
  book('x10', 'Normal People', 'Sally Rooney', 266, ['literary', 'romance'], 2018, ''),
];

// More of the catalogue, so a search can fill several batches, and other editions of some books,
// which the real ranking folds into one result.
const MORE = [
  ['y01', 'The Haunting of Hill House', 'Shirley Jackson', 246, ['gothic', 'horror'], 1959],
  ['y02', 'We Have Always Lived in the Castle', 'Shirley Jackson', 214, ['gothic', 'fiction'], 1962],
  ['y03', 'The Turn of the Screw', 'Henry James', 128, ['gothic', 'classics'], 1898],
  ['y04', 'Dracula', 'Bram Stoker', 418, ['gothic', 'horror', 'classics'], 1897],
  ['y05', 'Northanger Abbey', 'Jane Austen', 256, ['gothic', 'classics', 'romance'], 1817],
  ['y06', 'The Woman in White', 'Wilkie Collins', 672, ['gothic', 'classics', 'mystery'], 1859],
  ['y07', 'Rebecca\u2019s Tale', 'Sally Beauman', 464, ['gothic', 'romance'], 2001],
  ['y08', 'Jamaica Inn', 'Daphne du Maurier', 352, ['gothic', 'romance', 'adventure'], 1936],
  ['y09', 'The Little Stranger', 'Sarah Waters', 512, ['gothic', 'literary'], 2009],
  ['y10', 'Gideon the Ninth', 'Tamsyn Muir', 448, ['fantasy', 'gothic'], 2019],
  ['y11', 'Wide Sargasso Sea', 'Jean Rhys', 171, ['classics', 'gothic', 'literary'], 1966],
  ['y12', 'The Historian', 'Elizabeth Kostova', 642, ['gothic', 'mystery'], 2005],
  ['y13', 'Emma', 'Jane Austen', 474, ['classics', 'romance'], 1815],
  ['y14', 'Sense and Sensibility', 'Jane Austen', 352, ['classics', 'romance'], 1811],
  ['y15', 'Mansfield Park', 'Jane Austen', 464, ['classics', 'romance'], 1814],
  ['y16', 'North and South', 'Elizabeth Gaskell', 480, ['classics', 'romance'], 1855],
  ['y17', 'Middlemarch', 'George Eliot', 880, ['classics', 'literary'], 1871],
  ['y18', 'Anna Karenina', 'Leo Tolstoy', 864, ['classics', 'romance', 'literary'], 1878],
  ['y19', 'The Age of Innocence', 'Edith Wharton', 362, ['classics', 'romance'], 1920],
  ['y20', 'Tess of the d\u2019Urbervilles', 'Thomas Hardy', 518, ['classics', 'literary'], 1891],
  ['y21', 'The Odyssey', 'Homer', 541, ['mythology', 'classics', 'poetry'], 1000],
  ['y22', 'Mythos', 'Stephen Fry', 352, ['mythology', 'nonfiction'], 2017],
  ['y23', 'Ariadne', 'Jennifer Saint', 400, ['mythology', 'fantasy'], 2021],
  ['y24', 'The Silence of the Girls', 'Pat Barker', 336, ['mythology', 'literary'], 2018],
  ['y25', 'Milk and Honey', 'Rupi Kaur', 208, ['poetry'], 2014],
  ['y26', 'Ariel', 'Sylvia Plath', 81, ['poetry', 'classics'], 1965],
  ['y27', 'Love in the Time of Cholera', 'Gabriel Garc\u00eda M\u00e1rquez', 348, ['literary', 'romance', 'classics'], 1985],
  ['y28', 'The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid', 400, ['romance', 'fiction'], 2017],
  ['y29', 'Red, White & Royal Blue', 'Casey McQuiston', 421, ['romance', 'fiction'], 2019],
  ['y30', 'The Love Hypothesis', 'Ali Hazelwood', 384, ['romance', 'fiction'], 2021],
  ['y31', 'If We Were Villains', 'M. L. Rio', 352, ['dark academia', 'mystery'], 2017],
  ['y32', 'Babel', 'R. F. Kuang', 544, ['dark academia', 'fantasy'], 2022],
  ['y33', 'The Maidens', 'Alex Michaelides', 352, ['dark academia', 'mystery'], 2021],
  ['y34', 'Ninth House', 'Leigh Bardugo', 480, ['dark academia', 'fantasy', 'horror'], 2019],
  ['y35', 'The Ocean at the End of the Lane', 'Neil Gaiman', 181, ['fantasy', 'literary'], 2013],
].map(([id, title, author, pages, genres, year]) => book(id, title, author, pages, genres, year, '', 'Penguin Classics'));

// Other editions of books above: same title and author, a different publisher, year or language.
const EDITIONS = [
  book('b02e1', 'Circe', 'Madeline Miller', 400, ['mythology', 'fantasy'], 2020, 'The daughter of a Titan is banished to an island, where she learns witchcraft and finds her own voice.', 'Bloomsbury'),
  book('b02e2', 'Circe', 'Madeline Miller', 448, ['mythology', 'fantasy'], 2019, '', 'Debolsillo', 'es'),
  book('b03e1', 'Jane Eyre (Penguin Classics)', 'Charlotte Bront\u00eb', 480, ['classics', 'gothic', 'romance'], 2006, '', 'Penguin Classics'),
  book('b03e2', 'Jane Eyre: An Autobiography', 'Charlotte Bront\u00eb', 624, ['classics', 'gothic', 'romance'], 1998, '', 'Oxford University Press'),
  book('b11e1', 'Pride & Prejudice', 'Jane Austen', 400, ['classics', 'romance'], 2003, '', 'Vintage Classics'),
  book('x07e1', 'Beloved', 'Toni Morrison', 321, ['literary', 'classics'], 2004, '', 'Vintage'),
  book('b01e1', 'Rebecca', 'Daphne du Maurier', 449, ['gothic', 'fiction'], 2003, '', 'Virago'),
];

let state = null;

function seed() {
  const lib = [
    ['b01', 'reading', null, 212, daysAgo(18), null],
    ['b09', 'reading', null, 90, daysAgo(6), null],
    ['b02', 'read', 5, 393, daysAgo(40), daysAgo(12)],
    ['b03', 'read', 4, 532, daysAgo(70), daysAgo(41)],
    ['b04', 'read', 5, 272, daysAgo(90), daysAgo(63)],
    ['b05', 'read', 4.5, 449, daysAgo(120), daysAgo(95)],
    ['b06', 'read', 4, 288, daysAgo(150), daysAgo(121)],
    ['b07', 'read', 3.5, 416, daysAgo(180), daysAgo(150)],
    ['b08', 'read', 5, 378, daysAgo(60), daysAgo(30)],
    ['b10', 'read', 3, 296, daysAgo(205), daysAgo(176)],
    ['b11', 'read', 4, 432, daysAgo(230), daysAgo(200)],
    ['b14', 'want', null, 0, null, null],
    ['b12', 'want', null, 0, null, null],
    ['b13', 'paused', null, 120, daysAgo(80), null],
  ].map(([book_id, status, rating, progress, started_at, finished_at], i) => ({
    id: `ub${i + 1}`, user_id: 'mock', book_id, status, rating, progress, started_at, finished_at,
    created_at: new Date().toISOString(), updated_at: new Date(Date.now() - i * 3600e3).toISOString(),
  }));

  const entry = (id, book_id, content, quote, page_number, tags, ago) => ({
    id, user_id: 'mock', book_id, content, quote, page_number, tags, created_at: new Date(Date.now() - ago * 86400e3).toISOString(),
  });
  const journal = [
    entry('j1', 'b01', 'The house is a character, and it is watching her.', null, 88, ['memory', 'jealousy', 'manor houses'], 14),
    entry('j2', 'b01', 'Mrs Danvers is genuinely unsettling. I read this chapter with the lights on.', null, 154, ['obsession', 'fear'], 8),
    entry('j3', 'b01', null, 'Who is the real Rebecca, and does it matter?', 212, ['memory', 'obsession'], 2),
    entry('j4', 'b03', 'Jane never once asks to be rescued.', null, 301, ['independence', 'manor houses', 'memory'], 40),
    entry('j5', 'b07', 'Nobody in this book is likeable and I cannot look away.', null, 190, ['obsession', 'revenge', 'manor houses'], 148),
    entry('j6', 'b02', null, 'Loneliness taught her more than any god did.', 118, ['solitude', 'myth', 'independence', 'grief'], 11),
    entry('j7', 'b08', 'I cried on the train and I do not regret it.', null, 361, ['grief', 'myth', 'love'], 29),
    entry('j8', 'b04', 'A house of statues, and somehow the most comforting book of the year.', null, 144, ['solitude', 'memory', 'wonder'], 62),
    entry('j9', 'b05', 'Beth, always Beth.', null, 301, ['sisters', 'home', 'grief'], 94),
    entry('j10', 'b06', null, 'I keep thinking about the fig tree.', 64, ['solitude', 'identity', 'youth'], 120),
    entry('j11', 'b09', 'They are all so sure of themselves, which is the danger.', null, 77, ['obsession', 'guilt', 'youth'], 5),
    entry('j12', 'b10', 'Quiet, and then suddenly it is not.', null, 202, ['grief', 'youth', 'love'], 175),
    entry('j13', 'b11', 'Second proposals are always better written.', null, 250, ['love', 'class'], 199),
  ];

  const sessions = {};
  const rand = rng(21);
  for (let i = 0; i < 182; i++) {
    const recentRun = i < 12;
    if (recentRun || rand() < 0.5) {
      sessions[daysAgo(i)] = { pages: 8 + Math.round(rand() * 62), minutes: 10 + Math.round(rand() * 60), sessions: 1 };
    }
  }

  state = {
    user: { id: 'mock', name: 'Isha', bio: 'Slow gothic novels and sad girl classics.', avatar_url: null, created_at: '2024-03-02T00:00:00Z' },
    lib, journal, sessions,
    connections: [
      { id: 'c1', user_id: 'mock', from_book_id: 'b01', to_book_id: 'b09', connection_type: 'manual', label: 'both about people you cannot trust', weight: 1 },
      { id: 'c2', user_id: 'mock', from_book_id: 'b02', to_book_id: 'b11', connection_type: 'manual', label: null, weight: 1 },
    ],
    shelves: [
      { id: 's1', name: 'Autumn, gently', book_count: 5, ids: ['b01', 'b03', 'b05', 'b07', 'b13'] },
      { id: 's2', name: 'Slow-burn romances', book_count: 3, ids: ['b11', 'b14', 'b08'] },
      { id: 's3', name: 'Books that broke me', book_count: 4, ids: ['b05', 'b06', 'b10', 'b12'] },
    ],
    goals: [
      { id: 'g1', type: 'yearly_books', target: 26, year: new Date().getFullYear() },
      { id: 'g2', type: 'yearly_pages', target: 8000, year: new Date().getFullYear() },
    ],
    // Quick tags put on a book itself (book_id -> tags), apart from the tags on inscriptions.
    extraBooks: [], // books created by a mock import
    imports: {},
    quickTags: { b01: ['gothic'], b03: ['gothic', 'classics'], b09: ['dark academia'], b02: ['myth'], b13: ['gothic'] },
    // Individual sessions, so a book's page can list them and take them back.
    sessionLog: [
      ['b01', 24, 1], ['b01', 31, 2], ['b01', 18, 4], ['b09', 22, 0], ['b09', 40, 3],
    ].map(([book_id, pages, ago], i) => ({ id: `sl${i + 1}`, book_id, pages_read: pages, duration_minutes: null, session_date: daysAgo(ago), n: i + 1 })),
    counter: 100,
    importCalls: 0,
    // Where the stars were last put ({ bookId: [x, y] }), as the real app saves it.
    layout: null,
  };

  // "Enter with an empty account" (see /mock): a brand new reader, for first-run screens.
  if (typeof document !== 'undefined' && document.cookie.includes('bv_mock_empty=1')) {
    Object.assign(state, { lib: [], journal: [], sessions: {}, connections: [], shelves: [], goals: [], quickTags: {}, sessionLog: [], extraBooks: [], imports: {} });
  } else if (typeof document !== 'undefined' && document.cookie.includes('bv_mock_big=1')) {
    // "Enter with 1,000 books" (see /mock).
    addBigLibrary(1000);
  }
}

const ADJECTIVES = ['Silent', 'Hollow', 'Crimson', 'Gilded', 'Forgotten', 'Winter', 'Salt', 'Paper', 'Midnight', 'Velvet', 'Iron', 'Wild', 'Pale', 'Burning', 'Quiet', 'Last', 'Second', 'Distant', 'Fragile', 'Amber'];
const NOUNS = ['House', 'Garden', 'Letters', 'Sea', 'Crown', 'Orchard', 'Archive', 'Bridge', 'Daughters', 'Oath', 'Harbour', 'Lantern', 'Thread', 'Season', 'Atlas', 'Mirror', 'Clock', 'River', 'Hours', 'Names'];
const FIRST = ['Ada', 'Beatrix', 'Clara', 'Daphne', 'Eleanor', 'Florence', 'Greta', 'Harriet', 'Iris', 'Josephine', 'Katharine', 'Lucy', 'Mabel', 'Nora', 'Ottilie', 'Philippa', 'Quinn', 'Rosalind', 'Sylvie', 'Thea'];
const LAST = ['Ashcroft', 'Bellamy', 'Calloway', 'Dorsey', 'Everhart', 'Fairweather', 'Gallagher', 'Hargreaves', 'Ingram', 'Jessop', 'Kingsley', 'Lockhart', 'Marlowe', 'Nightingale', 'Okafor', 'Pemberton', 'Quill', 'Rutherford', 'Sinclair', 'Thorne'];
// Each cluster has a few genres and a few tags; some tags appear in several, which is what joins clusters up.
const CLUSTERS = [
  { genres: ['gothic', 'horror'], tags: ['manor houses', 'obsession', 'fear', 'memory', 'ghosts', 'secrets'] },
  { genres: ['romance'], tags: ['slow burn', 'love', 'class', 'second chances', 'letters', 'longing'] },
  { genres: ['mythology', 'fantasy'], tags: ['myth', 'gods', 'grief', 'heroes', 'witches', 'epic'] },
  { genres: ['literary'], tags: ['solitude', 'identity', 'youth', 'family', 'memory', 'city'] },
  { genres: ['dark academia', 'mystery'], tags: ['campus', 'guilt', 'friendship', 'murder', 'secrets', 'obsession'] },
  { genres: ['classics'], tags: ['society', 'marriage', 'class', 'war', 'morality', 'journey'] },
  { genres: ['science fiction'], tags: ['space', 'future', 'machines', 'survival', 'exploration', 'first contact'] },
  { genres: ['nonfiction', 'history'], tags: ['ideas', 'history', 'science', 'essays', 'memoir', 'nature'] },
];

/**
 * Add a library of hundreds of invented books to the sample one (cookie bv_mock_big, from /mock):
 * for paging, search, bulk changes and the sky at a size where it can fail.
 */
function addBigLibrary(count) {
  const rand = rng(77);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const used = new Set();
  const authors = Array.from({ length: 60 }, () => `${pick(FIRST)} ${pick(LAST)}`);
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const cluster = CLUSTERS[Math.floor(rand() * CLUSTERS.length)];
    let title;
    do {
      title = rand() < 0.5 ? `The ${pick(ADJECTIVES)} ${pick(NOUNS)}` : `${pick(NOUNS)} of ${pick(ADJECTIVES)} ${pick(NOUNS)}s`;
    } while (used.has(title));
    used.add(title);
    const id = `bg${String(i + 1).padStart(4, '0')}`;
    const clusterAt = CLUSTERS.indexOf(cluster);
    const author = authors[(clusterAt * 7 + Math.floor(rand() * 8)) % authors.length];
    const entry = book(id, title, author, 120 + Math.round(rand() * 730), [...cluster.genres.slice(0, 1 + Math.round(rand()))], 1850 + Math.floor(rand() * 175), '', 'Mock House Press');
    state.extraBooks.push(entry);

    // Two to four tags: mostly the cluster's own, sometimes one from another cluster (a bridge).
    const tags = new Set();
    const own = 2 + Math.floor(rand() * 2);
    while (tags.size < own) tags.add(pick(cluster.tags));
    if (rand() < 0.3) tags.add(pick(pick(CLUSTERS).tags));
    state.quickTags[id] = [...tags];

    const roll = rand();
    const status = roll < 0.68 ? 'read' : roll < 0.84 ? 'want' : roll < 0.87 ? 'reading' : roll < 0.9 ? 'paused' : 'dnf';
    const finishedAgo = 3 + Math.floor(rand() * 2900);
    const created = new Date(now - (finishedAgo + 10) * 86400e3).toISOString();
    state.lib.push({
      id: `ub${id}`, user_id: 'mock', book_id: id, status,
      rating: status === 'read' ? [2, 3, 3.5, 4, 4, 4.5, 5][Math.floor(rand() * 7)] : null,
      progress: status === 'read' ? entry.pages : status === 'want' ? 0 : Math.round(entry.pages * rand()),
      started_at: status === 'want' ? null : daysAgo(finishedAgo + 14),
      finished_at: status === 'read' ? daysAgo(finishedAgo) : null,
      created_at: created,
      // Whole runs share one time, as the books of one import do: the order of books with equal times must still hold.
      updated_at: new Date(now - Math.floor(i / 25) * 3600e3 * 7).toISOString(),
    });
  }
  const ids = state.extraBooks.map((b) => b.id);
  for (const [name, size] of [['Beach reads', 60], ['Comfort rereads', 35], ['To lend', 20], ['Unfinished business', 45]]) {
    const start = Math.floor(rand() * (ids.length - size));
    state.shelves.push({ id: `sbig${state.shelves.length + 1}`, name, book_count: size, ids: ids.slice(start, start + size) });
  }
}

/** An Error that carries an HTTP status, like the real api() produces. */
const httpError = (status, message) => Object.assign(new Error(message), { status });

const catalogue = () => [...BOOKS, ...EXTRA, ...MORE, ...EDITIONS, ...(state?.extraBooks || [])];
let indexed = { count: -1, byId: new Map() };
const bookOf = (id) => {
  const count = state?.extraBooks?.length ?? 0;
  if (indexed.count !== count) indexed = { count, byId: new Map(catalogue().map((b) => [b.id, b])) };
  return indexed.byId.get(id) || null;
};
const withBook = (ub) => ({ ...ub, book: bookOf(ub.book_id) });

/** A book's tags: quick tags and inscription tags, with where each came from (like the real server). */
function tagMap(bookId) {
  const out = new Map();
  for (const tag of state.quickTags[bookId] || []) out.set(tag, 'book');
  for (const entry of state.journal.filter((e) => e.book_id === bookId)) {
    for (const tag of entry.tags) out.set(tag, out.get(tag) === 'book' || out.get(tag) === 'both' ? 'both' : 'inscription');
  }
  return out;
}
const tagsOfBook = (bookId) => [...tagMap(bookId).keys()];
const libraryIds = () => new Set(state.lib.map((ub) => ub.book_id));

const SORTS = {
  recent: (ub) => ub.updated_at,
  added: (ub) => ub.created_at,
  finished: (ub) => ub.finished_at,
  rating: (ub) => (ub.rating == null ? null : Number(ub.rating)),
  title: (ub) => bookOf(ub.book_id)?.title.toLowerCase(),
  author: (ub) => (bookOf(ub.book_id)?.author || '').toLowerCase() || null,
  pages: (ub) => bookOf(ub.book_id)?.pages || null,
};
const DESCENDING = new Set(['recent', 'added', 'finished', 'rating', 'pages']);

/** GET /api/library with its filters (status, shelf, words), its orders and its pages, as the real route does them. */
function libraryPage(q) {
  const status = q.get('status');
  const sort = q.get('sort') || 'recent';
  const words = plain(q.get('q') || '').split(' ').filter(Boolean);
  const shelf = q.get('shelf') ? new Set(state.shelves.find((s) => s.id === q.get('shelf'))?.ids || []) : null;
  const limit = Number(q.get('limit')) || 200;
  const offset = Number(q.get('offset')) || 0;

  const inScope = state.lib.filter((ub) => {
    if (q.get('book_id') && ub.book_id !== q.get('book_id')) return false;
    if (shelf && !shelf.has(ub.book_id)) return false;
    const b = bookOf(ub.book_id);
    const text = plain(`${b?.title} ${b?.author || ''}`);
    return words.every((w) => text.includes(w));
  });
  const rows = inScope.filter((ub) => !status || ub.status === status);

  // Books without a value (no rating, no date) go last, whichever way the order runs; ties are broken by id.
  const key = SORTS[sort] || SORTS.recent;
  const sign = DESCENDING.has(sort) ? -1 : 1;
  rows.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    if (x == null || y == null) return x == null && y == null ? (a.id < b.id ? -1 : 1) : x == null ? 1 : -1;
    return x < y ? -sign : x > y ? sign : a.id < b.id ? -1 : 1;
  });

  const out = { data: clone(rows.slice(offset, offset + limit).map(withBook)), total: rows.length, offset };
  if (q.get('counts') === '1') {
    out.counts = { all: inScope.length };
    for (const s of ['want', 'reading', 'read', 'paused', 'dnf']) out.counts[s] = inScope.filter((ub) => ub.status === s).length;
  }
  return out;
}

function streaks(sessions) {
  const days = Object.keys(sessions).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const day of days) {
    const t = new Date(`${day}T00:00:00Z`).getTime();
    run = prev !== null && t - prev === 86400000 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = t;
  }
  let current = 0;
  for (let i = 0; i < 400 && sessions[daysAgo(i)]; i++) current++;
  if (current === 0) for (let i = 1; i < 400 && sessions[daysAgo(i)]; i++) current++;
  return { current, longest };
}

function goalCurrent(goal) {
  if (goal.type === 'yearly_books') {
    return state.lib.filter((ub) => ub.status === 'read' && ub.finished_at?.startsWith(String(goal.year))).length;
  }
  return Object.entries(state.sessions).filter(([d]) => d.startsWith(String(goal.year))).reduce((s, [, v]) => s + v.pages, 0);
}

function analytics(year) {
  const read = state.lib.filter((ub) => ub.status === 'read' && ub.finished_at?.startsWith(String(year)));
  const monthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, booksRead: 0, pagesRead: 0, readingMinutes: 0 }));
  for (const ub of read) monthly[Number(ub.finished_at.slice(5, 7)) - 1].booksRead++;
  let totalPages = 0;
  let totalMinutes = 0;
  const heat = {};
  for (const [day, v] of Object.entries(state.sessions)) {
    if (!day.startsWith(String(year))) continue;
    totalPages += v.pages;
    totalMinutes += v.minutes;
    const m = monthly[Number(day.slice(5, 7)) - 1];
    m.pagesRead += v.pages;
    m.readingMinutes += v.minutes;
    heat[day] = v;
  }
  const rated = read.filter((ub) => ub.rating != null);
  const genres = {};
  for (const ub of read) for (const g of bookOf(ub.book_id)?.genres || []) genres[g] = (genres[g] || 0) + 1;
  const active = Object.keys(heat).length;
  return {
    year,
    booksReadCount: read.length,
    totalPages,
    totalMinutes,
    averageRating: rated.length ? Math.round((rated.reduce((s, ub) => s + Number(ub.rating), 0) / rated.length) * 10) / 10 : null,
    pagesPerActiveDay: active ? Math.round(totalPages / active) : 0,
    monthlyStats: monthly,
    heatmapData: heat,
    streak: streaks(state.sessions),
    genreBreakdown: Object.entries(genres).map(([genre, count]) => ({ genre, count })).sort((a, b) => b.count - a.count),
    currentlyReading: state.lib.filter((ub) => ub.status === 'reading').map(withBook),
    goals: state.goals.filter((g) => g.year === year).map((g) => ({ ...g, current: goalCurrent(g) })),
  };
}

/** What GET /api/constellation sends: the stars, the reader's own ribbons, the most used tags and the saved places. */
function sky() {
  const nodes = state.lib.map((ub) => {
    const b = bookOf(ub.book_id);
    return {
      id: b.id, title: b.title, author: b.author, coverUrl: null, pages: b.pages, genres: b.genres, tags: tagsOfBook(b.id),
      status: ub.status, rating: ub.rating, startedAt: ub.started_at, finishedAt: ub.finished_at,
    };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const manual = state.connections
    .filter((c) => ids.has(c.from_book_id) && ids.has(c.to_book_id))
    .map((c) => ({ source: c.from_book_id, target: c.to_book_id, type: 'manual', label: c.label, weight: 1 }));
  const counts = {};
  for (const n of nodes) for (const t of n.tags) counts[t] = (counts[t] || 0) + 1;
  const topTags = Object.entries(counts).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 15);
  const layout = state.layout ? Object.fromEntries(Object.entries(state.layout).filter(([id]) => ids.has(id))) : null;
  return { nodes, manual, topTags, layout };
}

function insights() {
  const counts = {};
  for (const ub of state.lib) for (const t of tagsOfBook(ub.book_id)) counts[t] = (counts[t] || 0) + 1;
  const rank = (m) => Object.entries(m).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
  const quarters = {};
  for (const ub of state.lib.filter((u) => u.status === 'read' && u.finished_at)) {
    const q = `${ub.finished_at.slice(0, 4)}-Q${Math.ceil(Number(ub.finished_at.slice(5, 7)) / 3)}`;
    const entry = (quarters[q] ||= { period: q, books: 0, tags: {} });
    entry.books++;
    for (const t of tagsOfBook(ub.book_id)) entry.tags[t] = (entry.tags[t] || 0) + 1;
  }
  const phases = Object.values(quarters).sort((a, b) => (a.period < b.period ? 1 : -1)).slice(0, 8)
    .map((q) => ({ period: q.period, books: q.books, topTags: rank(q.tags).slice(0, 3) }));
  const latest = phases.find((p) => p.topTags.length);
  return {
    topTags: rank(counts).slice(0, 10),
    phases,
    headline: latest ? `In ${latest.period.replace('-', ' ')}, you kept coming back to "${latest.topTags[0].tag}" (${latest.topTags[0].count} of ${latest.books} books).` : null,
  };
}

const BATCH = 24;

/** GET /api/books/search: ranked with the real ranking code, edition folded together, answered in batches. */
function searchPage(q) {
  const query = q.get('q') || '';
  const batch = q.get('after') === null ? 0 : Number(q.get('after'));
  const words = plain(query).split(' ').filter(Boolean);
  const pool = catalogue().filter((b) => !/^(bg|imp)/.test(b.id));
  const found = pool.filter((b) => {
    const text = plain(`${b.title} ${b.author} ${b.genres.join(' ')}`);
    return words.every((w) => text.includes(w));
  });
  const ranked = rankBooks(found, query, { lang: 'en' });
  const statusOf = (id) => state.lib.find((ub) => ub.book_id === id)?.status || null;
  const books = ranked.slice(batch * BATCH, (batch + 1) * BATCH).map(({ description: _d, source_id: _s, ...b }) => {
    const owned = [b, ...b.editions].find((copy) => statusOf(copy.id));
    return { ...b, user_status: owned ? statusOf(owned.id) : null, owned_id: owned && owned.id !== b.id ? owned.id : null };
  });
  return { books: clone(books), next: (batch + 1) * BATCH < ranked.length ? batch + 1 : null, totalItems: ranked.length, source: 'google', degraded: false };
}

/** Route a fake API call. Mirrors the shapes returned by the real routes. */
export async function mockApi(path, options = {}) {
  const { method = 'GET', body } = options;
  if (!state) seed();
  // To linger on loading skeletons: in the console, `window.__bvMockDelay = 5000` (milliseconds).
  const slow = typeof window !== 'undefined' ? window.__bvMockDelay : null;
  await sleep(slow ?? 180 + Math.round(Math.random() * 220));

  // To see an error screen: in the console, `window.__bvMockFail = ['/api/analytics']`
  // makes every call whose path starts with one of those fail; set it to null to heal.
  const failing = typeof window !== 'undefined' ? window.__bvMockFail : null;
  if (failing?.some((prefix) => path.startsWith(prefix))) throw httpError(500, 'The server had a problem. (simulated)');

  const url = new URL(path, 'http://mock.local');
  const p = url.pathname;
  const q = url.searchParams;
  const next = () => `m${state.counter++}`;

  if (method === 'GET') {
    if (p === '/api/user') return { data: clone(state.user) };
    if (p === '/api/export') {
      return { format: 'bookverse-export-v1', note: 'Sample data from review mode.', profile: clone(state.user), library: clone(state.lib.map(withBook)), inscriptions: clone(state.journal) };
    }
    if (p === '/api/library') return libraryPage(q);
    if (p === '/api/home') {
      const stars = [...state.lib]
        .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
        .slice(0, 11)
        .map((ub) => ({ id: ub.book_id, title: bookOf(ub.book_id).title }));
      const ids = new Set(stars.map((s) => s.id));
      const manualAmong = state.connections
        .filter((c) => ids.has(c.from_book_id) && ids.has(c.to_book_id))
        .map((c) => ({ source: c.from_book_id, target: c.to_book_id, type: 'manual', label: c.label, weight: 1 }));
      const edges = allThreads(manualAmong, deriveEdges(stars.map((s) => ({ id: s.id, tags: tagsOfBook(s.id), genres: bookOf(s.id).genres })), { neighbours: 3 }));
      const inscriptions = [...state.journal]
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .slice(0, 4)
        .map((e) => ({ ...e, book_title: bookOf(e.book_id)?.title || null }));
      const upNext = state.lib
        .filter((ub) => ub.status === 'want')
        .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
        .slice(0, 4)
        .map(withBook);
      return clone({ analytics: analytics(new Date().getFullYear()), stars, edges, inscriptions, upNext });
    }
    const folio = p.match(/^\/api\/folio\/([^/]+)$/);
    if (folio) {
      const id = folio[1];
      const book = bookOf(id);
      if (!book) throw httpError(404, 'Book not found');
      // Threads: the reader's own ribbons, then the books that share the most tags (worked out, never stored).
      const held = new Map();
      for (const ub of state.lib) for (const t of tagsOfBook(ub.book_id)) held.set(t, (held.get(t) || 0) + 1);
      const candidates = state.lib.filter((ub) => ub.book_id !== id).map((ub) => ({ id: ub.book_id, tags: tagsOfBook(ub.book_id) }));
      const nearby = nearestBooks(tagsOfBook(id), candidates, held, state.lib.length).map((n) => ({ id: n.id, title: bookOf(n.id).title, shared: n.shared }));
      const ribbons = state.connections
        .filter((c) => c.from_book_id === id || c.to_book_id === id)
        .map((c) => {
          const other = c.from_book_id === id ? c.to_book_id : c.from_book_id;
          return { id: other, title: bookOf(other)?.title, label: c.label };
        })
        .filter((r) => r.title);
      return clone({
        book,
        entry: state.lib.find((ub) => ub.book_id === id) || null,
        inscriptions: state.journal.filter((e) => e.book_id === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
        sessions: state.sessionLog
          .filter((s) => s.book_id === id)
          .sort((a, b) => (a.session_date < b.session_date ? 1 : a.session_date > b.session_date ? -1 : b.n - a.n))
          .slice(0, 8),
        shelves: state.shelves.map((s) => ({ id: s.id, name: s.name, has_book: s.ids.includes(id) })),
        threads: mergeThreads(ribbons, nearby),
        tags: [...tagMap(id)].map(([tag, source]) => ({ tag, source })),
      });
    }
    if (p === '/api/analytics') return clone(analytics(Number(q.get('year')) || new Date().getFullYear()));
    if (p === '/api/constellation') return clone(sky());
    if (p === '/api/constellation/next') {
      // "Next for your sky": books from the sample catalogue in the themes the reader reads apart.
      const { nodes } = sky();
      const pairs = bridgePairs(nodes);
      if (pairs.length === 0) return { suggestions: [], reason: nodes.length < 6 ? 'few' : 'none' };
      const mine = libraryIds();
      const pool = [...MORE, ...EXTRA].filter((b) => !mine.has(b.id));
      const offered = new Set();
      const suggestions = [];
      for (const pair of pairs) {
        const both = pool.filter((b) => !offered.has(b.id) && (b.genres.includes(pair.a) || b.genres.includes(pair.b)));
        for (const b of both.slice(0, 3)) {
          offered.add(b.id);
          suggestions.push({ id: b.id, title: b.title, author: b.author, cover_url: null, pages: b.pages, publication_date: b.publication_date, genres: b.genres, joins: [pair.a, pair.b] });
        }
      }
      return clone({ suggestions, reason: suggestions.length ? null : 'none' });
    }
    if (p === '/api/insights') return clone(insights());
    if (p === '/api/goals') {
      const year = Number(q.get('year')) || new Date().getFullYear();
      return { data: clone(state.goals.filter((g) => g.year === year).map((g) => ({ ...g, current: goalCurrent(g) }))) };
    }
    if (p === '/api/shelves') return { data: clone(state.shelves.map(({ ids, ...s }) => ({ ...s, book_ids: ids, book_count: ids.length }))) };
    if (p === '/api/sessions') {
      const rows = state.sessionLog
        .filter((s) => !q.get('book_id') || s.book_id === q.get('book_id'))
        .sort((a, b) => (a.session_date < b.session_date ? 1 : a.session_date > b.session_date ? -1 : b.n - a.n))
        .slice(0, Number(q.get('limit')) || 100);
      return { data: clone(rows) };
    }
    const shelfBooks = p.match(/^\/api\/shelves\/([^/]+)\/books$/);
    if (shelfBooks) {
      const shelf = state.shelves.find((s) => s.id === shelfBooks[1]);
      return { data: clone((shelf?.ids || []).map((book_id) => ({ book_id, added_at: new Date().toISOString(), book: bookOf(book_id) }))) };
    }
    if (p === '/api/journal') {
      let rows = [...state.journal].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      if (q.get('book_id')) rows = rows.filter((e) => e.book_id === q.get('book_id'));
      if (q.get('tag')) rows = rows.filter((e) => e.tags.includes(q.get('tag')));
      const term = (q.get('q') || '').trim().toLowerCase();
      if (term.length >= 2) rows = rows.filter((e) => (e.content || '').toLowerCase().includes(term) || (e.quote || '').toLowerCase().includes(term));
      const offset = Number(q.get('offset')) || 0;
      const page = rows.slice(offset, offset + (Number(q.get('limit')) || 100)).map((e) => ({ ...e, book: bookOf(e.book_id) }));
      return { data: clone(page), total: rows.length };
    }
    const thread = p.match(/^\/api\/tag\/([^/]+)$/);
    if (thread) {
      const tag = decodeURIComponent(thread[1]).toLowerCase();
      const mine = libraryIds();
      const ids = [...mine].filter((id) => tagsOfBook(id).includes(tag));
      const books = state.lib.filter((ub) => ids.includes(ub.book_id)).map(withBook);
      const counts = {};
      for (const id of ids) for (const t of tagsOfBook(id)) if (t !== tag) counts[t] = (counts[t] || 0) + 1;
      const related = Object.entries(counts).map(([name, count]) => ({ tag: name, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 10);
      const inscriptions = state.journal.filter((e) => e.tags.includes(tag) && mine.has(e.book_id)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((e) => ({ ...e, book: bookOf(e.book_id) }));
      return clone({ tag, books, inscriptions, related });
    }
    if (p === '/api/tags/preview') {
      const wanted = (q.get('tags') || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
      const mine = q.get('book_id');
      const data = state.lib
        .filter((ub) => ub.book_id !== mine)
        .map((ub) => ({ id: ub.book_id, title: bookOf(ub.book_id).title, shared: tagsOfBook(ub.book_id).filter((t) => wanted.includes(t)) }))
        .filter((m) => m.shared.length)
        .sort((a, b) => b.shared.length - a.shared.length)
        .slice(0, 5);
      return { data };
    }
    if (p === '/api/tags') {
      const prefix = (q.get('q') || '').toLowerCase();
      const counts = {};
      for (const id of libraryIds()) for (const t of tagsOfBook(id)) if (t.startsWith(prefix)) counts[t] = (counts[t] || 0) + 1;
      return { data: Object.entries(counts).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)) };
    }
    const one = p.match(/^\/api\/books\/([^/]+)$/);
    if (one && one[1] !== 'search') {
      const found = bookOf(one[1]);
      if (!found) throw httpError(404, 'Book not found');
      return clone(found);
    }
    if (p === '/api/books/search') return searchPage(q);
  }

  if (method === 'POST') {
    if (p === '/api/library') {
      const existing = state.lib.find((ub) => ub.book_id === body.book_id);
      if (existing) {
        existing.status = body.status;
        existing.updated_at = new Date().toISOString();
        if (body.status === 'reading' && !existing.started_at) existing.started_at = daysAgo(0);
        if (body.status === 'read') existing.finished_at = daysAgo(0);
        return { data: clone(existing) };
      }
      const row = {
        id: next(), user_id: 'mock', book_id: body.book_id, status: body.status, rating: null, progress: 0,
        started_at: body.status === 'reading' ? daysAgo(0) : null, finished_at: body.status === 'read' ? daysAgo(0) : null,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      state.lib.unshift(row);
      return { data: clone(row) };
    }
    if (p === '/api/sessions') {
      const row = state.lib.find((ub) => ub.book_id === body.book_id);
      if (!row) throw httpError(400, 'Add this book to your library before logging a session');
      const pages = Number(body.pages_read || 0);
      const minutes = Number(body.duration_minutes || 0);
      const day = body.session_date || daysAgo(0);
      const entry = { id: next(), book_id: body.book_id, pages_read: pages || null, duration_minutes: minutes || null, session_date: day, n: state.counter };
      state.sessionLog.push(entry);
      row.progress = Number(row.progress || 0) + pages;
      row.updated_at = new Date().toISOString();
      if (row.status === 'want' || row.status === 'paused') {
        row.status = 'reading';
        row.started_at ||= day;
      }
      const cell = (state.sessions[day] ||= { pages: 0, minutes: 0, sessions: 0 });
      cell.pages += pages;
      cell.minutes += minutes;
      cell.sessions++;
      return { data: clone(entry), user_book: clone(row) };
    }
    const shelfAdd = p.match(/^\/api\/shelves\/([^/]+)\/books$/);
    if (shelfAdd) {
      const shelf = state.shelves.find((s) => s.id === shelfAdd[1]);
      if (!shelf) throw httpError(404, 'Shelf not found');
      const ids = body.book_ids ?? [body.book_id];
      const mine = libraryIds();
      const added = ids.filter((id) => mine.has(id) && !shelf.ids.includes(id));
      shelf.ids.push(...added);
      const skipped = ids.filter((id) => !mine.has(id));
      return body.book_ids ? { data: added.map((book_id) => ({ shelf_id: shelf.id, book_id })), added, skipped } : { data: { shelf_id: shelf.id, book_id: body.book_id }, added };
    }
    if (p === '/api/journal') {
      const row = {
        id: next(), user_id: 'mock', book_id: body.book_id, content: body.content || null, quote: body.quote || null,
        page_number: body.page_number || null, tags: (body.tags || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean),
        created_at: new Date().toISOString(),
      };
      state.journal.unshift(row);
      return { data: clone(row) };
    }
    if (p === '/api/connections') {
      state.connections.push({ id: next(), user_id: 'mock', from_book_id: body.from_book_id, to_book_id: body.to_book_id, connection_type: 'manual', label: body.label || null, weight: 1 });
      return { data: { ok: true } };
    }
    if (p === '/api/shelves') {
      const shelf = { id: next(), name: body.name, book_count: 0, ids: [] };
      state.shelves.push(shelf);
      return { data: clone(shelf) };
    }
    if (p === '/api/goals') {
      const year = body.year || new Date().getFullYear();
      const found = state.goals.find((g) => g.type === body.type && g.year === year);
      if (found) found.target = body.target;
      else state.goals.push({ id: next(), type: body.type, target: body.target, year });
      return { data: { ok: true } };
    }
    const finish = p.match(/^\/api\/books\/([^/]+)\/finish$/);
    if (finish) {
      const row = state.lib.find((ub) => ub.book_id === finish[1]);
      if (!row) throw httpError(400, 'Add this book to your library first');
      row.status = 'read';
      row.finished_at = body.finished_at || daysAgo(0);
      if (body.rating !== undefined) row.rating = body.rating;
      const pages = bookOf(row.book_id)?.pages;
      if (pages && Number(row.progress || 0) < pages) row.progress = pages;
      row.updated_at = new Date().toISOString();
      if (body.note) {
        state.journal.unshift({ id: next(), user_id: 'mock', book_id: row.book_id, content: body.note, quote: null, page_number: null, tags: [], created_at: new Date().toISOString() });
      }
      if (body.tags?.length) state.quickTags[row.book_id] = [...new Set([...(state.quickTags[row.book_id] || []), ...body.tags.map((t) => String(t).toLowerCase().trim())])];
      return { data: clone(row) };
    }
    if (p === '/api/import/goodreads' && Array.isArray(body.rows)) {
      const everything = () => [...BOOKS, ...EXTRA, ...state.extraBooks];
      const record = (state.imports[body.import_id] ||= { books: [], journal: [] });
      const out = { processed: body.rows.length, imported: 0, alreadyInLibrary: 0, skipped: 0, failed: [], reviews: 0, tags: 0, undoSupported: true, books: [] };
      for (const item of body.rows) {
        // Pretend roughly one title in twelve cannot be found.
        if ((item.title.length + item.title.charCodeAt(0)) % 12 === 0) { out.failed.push(item.title); continue; }
        let book = everything().find((b) => b.title.toLowerCase() === item.title.toLowerCase());
        if (!book) {
          book = { id: 'imp' + (state.counter++), source_id: 'imp', title: item.title, author: item.author, pages: item.pages || 300, genres: [], description: '', isbn: item.isbn, cover_url: null, publication_date: null };
          state.extraBooks.push(book);
        }
        if (state.lib.some((ub) => ub.book_id === book.id)) { out.alreadyInLibrary++; continue; }
        const now = new Date().toISOString();
        state.lib.unshift({ id: next(), user_id: 'mock', book_id: book.id, status: item.status, rating: item.rating, progress: item.status === 'read' ? book.pages : 0, started_at: item.startedAt, finished_at: item.finishedAt, created_at: now, updated_at: now });
        record.books.push(book.id);
        if (item.shelves?.length) { state.quickTags[book.id] = item.shelves; out.tags += item.shelves.length; }
        if (item.review) {
          const id = next();
          state.journal.unshift({ id, user_id: 'mock', book_id: book.id, content: item.review, quote: null, page_number: null, tags: [], created_at: (item.finishedAt || item.dateAdded || now.slice(0, 10)) + 'T12:00:00.000Z' });
          record.journal.push(id);
          out.reviews++;
        }
        out.imported++;
        out.books.push({ id: book.id, title: book.title, tags: item.shelves || [] });
      }
      return out;
    }
    if (p === '/api/import/goodreads') {
      const total = 75;
      const offset = body.offset || 0;
      const processed = Math.min(30, total - offset);
      const done = offset + processed >= total;
      return {
        total, processed, imported: processed - (done ? 2 : 0), alreadyInLibrary: 0, skipped: 0,
        failed: done ? ['An Obscure Self-Published Title'] : [], nextOffset: done ? null : offset + processed,
      };
    }
  }

  if (method === 'PUT') {
    if (p === '/api/constellation/layout') {
      state.layout = Object.fromEntries(Object.entries(body.positions || {}).map(([id, [x, y]]) => [id, [Math.round(x), Math.round(y)]]));
      return { saved: Object.keys(state.layout).length };
    }
    if (p === '/api/book-tags') {
      if (!state.lib.some((ub) => ub.book_id === body.book_id)) throw httpError(400, 'Add this book to your library before tagging it');
      state.quickTags[body.book_id] = [...new Set((body.tags || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean))];
      return { data: { tags: state.quickTags[body.book_id] } };
    }
  }

  if (method === 'PATCH') {
    if (p === '/api/library' && Array.isArray(body.ids)) {
      const ids = new Set(body.ids);
      const rows = state.lib.filter((ub) => ids.has(ub.id));
      for (const row of rows) {
        row.status = body.status;
        row.updated_at = new Date().toISOString();
        if (body.status === 'read' && !row.finished_at) row.finished_at = daysAgo(0);
        if (body.status === 'reading' && !row.started_at) row.started_at = daysAgo(0);
      }
      return { data: clone(rows.map(({ id, status }) => ({ id, status }))), updated: rows.length };
    }
    if (p === '/api/library') {
      const row = state.lib.find((ub) => ub.id === body.id);
      if (!row) throw new Error('Not found');
      for (const k of ['status', 'rating', 'progress', 'started_at', 'finished_at']) if (body[k] !== undefined) row[k] = body[k];
      row.updated_at = new Date().toISOString();
      if (body.status === 'read' && body.finished_at === undefined) row.finished_at = daysAgo(0);
      return { data: clone(row) };
    }
    if (p === '/api/user') {
      for (const k of ['name', 'bio', 'avatar_url']) if (body[k] !== undefined) state.user[k] = body[k];
      return { data: clone(state.user) };
    }
    if (p === '/api/journal') {
      const entry = state.journal.find((e) => e.id === body.id);
      if (!entry) throw httpError(404, 'Not found');
      if (body.content !== undefined) entry.content = body.content || null;
      if (body.quote !== undefined) entry.quote = body.quote || null;
      if (body.tags !== undefined) entry.tags = [...new Set(body.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean))];
      return { data: clone(entry) };
    }
    if (p === '/api/shelves') {
      const shelf = state.shelves.find((s) => s.id === body.id);
      if (!shelf) throw httpError(404, 'Not found');
      if (body.name !== undefined) shelf.name = String(body.name).trim();
      const { ids, ...rest } = shelf;
      return { data: clone({ ...rest, book_ids: ids, book_count: ids.length }) };
    }
  }

  if (method === 'DELETE') {
    // Review mode: pretend, and keep the sample data so the screens stay usable.
    if (p === '/api/account') return { success: true };
    if (p === '/api/constellation/layout') {
      state.layout = null;
      return { success: true };
    }
    if (p === '/api/import/goodreads') {
      const record = state.imports[body.import_id];
      if (!record) return { success: true, books: 0, tags: 0, reviews: 0 };
      const ids = new Set(record.books);
      const tags = [...ids].reduce((n, id) => n + (state.quickTags[id]?.length || 0), 0);
      state.lib = state.lib.filter((ub) => !ids.has(ub.book_id));
      for (const id of ids) delete state.quickTags[id];
      state.journal = state.journal.filter((e) => !record.journal.includes(e.id));
      delete state.imports[body.import_id];
      return { success: true, books: ids.size, tags, reviews: record.journal.length };
    }
    if (p === '/api/library') {
      state.lib = state.lib.filter((ub) => ub.id !== body.id);
      return { success: true };
    }
    if (p === '/api/journal') {
      state.journal = state.journal.filter((e) => e.id !== body.id);
      return { success: true };
    }
    if (p === '/api/shelves') {
      state.shelves = state.shelves.filter((s) => s.id !== body.id);
      return { success: true };
    }
    const shelfRemove = p.match(/^\/api\/shelves\/([^/]+)\/books$/);
    if (shelfRemove) {
      const shelf = state.shelves.find((s) => s.id === shelfRemove[1]);
      const gone = new Set(body.book_ids ?? [body.book_id]);
      if (shelf) shelf.ids = shelf.ids.filter((id) => !gone.has(id));
      return { success: true };
    }
    if (p === '/api/sessions') {
      const at = state.sessionLog.findIndex((s) => s.id === body.id);
      if (at < 0) throw httpError(404, 'Session not found');
      const [gone] = state.sessionLog.splice(at, 1);
      const row = state.lib.find((ub) => ub.book_id === gone.book_id);
      if (row) row.progress = Math.max(0, Number(row.progress || 0) - (gone.pages_read || 0));
      const cell = state.sessions[gone.session_date];
      if (cell) {
        cell.pages -= gone.pages_read || 0;
        cell.minutes -= gone.duration_minutes || 0;
        cell.sessions--;
        if (cell.sessions <= 0) delete state.sessions[gone.session_date];
      }
      return { success: true };
    }
  }

  throw new Error(`Review mode has no sample data for ${method} ${p}`);
}
