# BookVerse

A personal reading archive. The differentiator is the **Reading Constellation**: your books as stars, joined by the tags you give them and the ribbons you draw yourself. See `docs/BookVerse PRD.html`.

Stack: Next.js 16 (App Router), React 19, Clerk (Google sign-in), Supabase (Postgres + RLS), Google Books and Open Library for the catalogue, SWR for the client's data, d3-force for the sky's layout.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. In the Supabase SQL Editor run, in order (each is safe to run more than once):
   1. `supabase/schema.sql`
   2. `supabase/rls_policies.sql`
   3. `supabase/migrations/002_backend_hardening.sql`
   4. `supabase/migrations/003_book_tags.sql` (quick tags on a book)
   5. `supabase/migrations/004_import_and_journal_search.sql` (undo for a Goodreads import, search of inscriptions)
   6. `supabase/migrations/005_search_and_editions.sql` (ranked, accent-blind search; publisher, language and popularity of each edition)
   7. `supabase/migrations/006_sky_layout.sql` (the sky remembers where each star was put)

   The app runs without 003 to 006; the features they add (quick tags, import undo, ranked search, a stable sky) simply wait until each is run.
4. In Supabase, add Clerk as a **third-party auth provider** (Authentication > Sign In / Up > Third-Party Auth). The API then uses Clerk's plain session token. If you still use the older JWT template, set `CLERK_SUPABASE_JWT_TEMPLATE=supabase`.
5. `npm run dev`. Other scripts: `npm test` (unit tests), `npm run lint`, `npm run typecheck`, `npm run build`.

Going live (Clerk production instance, domain, region, environment variables, post-deploy checklist) is in [docs/GO-LIVE.md](docs/GO-LIVE.md).

## API

Every route requires a signed-in user except `/api/health`. Errors are `{ "error": "..." }` with a 400 (bad input), 401, 404, 409, 429, 502 or 503 (a migration is needed) status. Dates are `YYYY-MM-DD`. Send the reader's **local** date as `today` on routes that accept it, so streaks and auto-set dates are right in their timezone.

| Route | Methods | Notes |
| --- | --- | --- |
| `/api/user` | GET, PATCH | Profile; created on first GET from the Clerk name and avatar |
| `/api/home` | GET | One request for the signed-in home page: analytics, the stars and their threads, the latest inscriptions, books to start |
| `/api/folio/[id]` | GET | One request for a book's page: the book, the reader's entry, inscriptions, sessions, shelves, tags and threads |
| `/api/books/search?q=&after=` | GET | Saved books, Google Books and Open Library at once, ranked, with the editions of one book folded into one result. Answered in batches: a batch with more says `next`, which goes back as `after`. Each book carries `user_status` and `owned_id`. 30 requests/min |
| `/api/books/[id]` | GET | One cached book |
| `/api/books/[id]/finish` | POST | Mark a book read in one go: rating, a line about it, tags, date |
| `/api/library` | GET, POST, PATCH, DELETE | GET takes `status`, `shelf`, `q` (words in the title or author, accents and capitals ignored), `sort` (recent, added, finished, rating, title, author, pages), `limit`, `offset`, `counts=1`. PATCH takes one `id`, or `ids` (up to 100) with a `status` |
| `/api/journal` | GET, POST, PATCH, DELETE | GET takes `book_id`, `tag`, `q`, `limit`, `offset`. Tags are normalised; the book must be in the library |
| `/api/tags?q=` | GET | `[{ tag, count }]` for autocomplete; quick tags and inscription tags together |
| `/api/tags/preview` | GET | Which books a set of tags would join a book to |
| `/api/tag/[tag]` | GET | One tag's books, inscriptions and related tags |
| `/api/book-tags` | GET, PUT | The quick tags on a book |
| `/api/sessions` | GET, POST, DELETE | Logging pages advances progress; deleting takes them back |
| `/api/shelves` | GET, POST, PATCH, DELETE | Each shelf comes with its `book_ids` |
| `/api/shelves/[id]/books` | GET, POST, DELETE | POST/DELETE take `book_id` or `book_ids` (up to 100); POST returns `added`, what was new, for undo |
| `/api/connections` | GET, POST, DELETE | The ribbons the reader draws between two books |
| `/api/constellation` | GET | `{ nodes, manual, topTags, layout }`. Threads from shared tags are **not** sent or stored; the page works them out (`deriveEdges` in `lib/sky.js`) |
| `/api/constellation/layout` | PUT, DELETE | Remember where each star is (`{ positions: { bookId: [x, y] } }`), or forget it |
| `/api/constellation/next` | GET | "Next for your sky": books in two subjects the reader reads apart, from Open Library |
| `/api/analytics` | GET | `?year=&today=`. Streaks use all sessions, not just the year |
| `/api/insights` | GET | Top tags and per-quarter reading phases, no LLM |
| `/api/goals` | GET, POST, DELETE | One goal per type per year. `current` is computed live |
| `/api/import/goodreads` | POST, DELETE | POST takes `{ rows (at most 40), import_id }` (the browser reads the CSV and sends it in batches); DELETE `{ import_id }` takes the whole import back |
| `/api/export` | GET | Everything the reader has kept, as JSON |
| `/api/account` | DELETE | Deletes the reader's data and their sign-in account (`{ confirm: "delete" }`) |

## How it fits together

- **Data on the client**: `lib/client-api.js` wraps SWR. `useApi` loads a path once for the whole app, `invalidate()` refreshes what a change touched, `optimistic()` and `useChanges()` show a change at once and put it back if the request fails, `useApiPages()` loads a list a page at a time. The pure state changes (`lib/folio-state.js`, `lib/home-state.js`) are unit tested.
- **Search** (`lib/google-books.js`, `lib/search-rank.js`): what is saved, Google Books (two pages of 20) and Open Library are asked together. The results are ranked (a whole-title match beats a partial one, an author search lifts that author, study guides sink, well-known books and covers break ties), the editions of one book are folded into one result, and only the books shown are saved to the shared cache. Google's field operators (`isbn:`, `intitle:`, `inauthor:`, `subject:`) answer with nothing at the moment, so plain words are used; Open Library's still work and are used for subject searches.
- **Library** (`lib/library-query.js`): search, sort, shelf filter and paging run in the database. `id` is always the last sort key, so books with equal times (every book of one import) are never repeated or missed between pages.
- **The sky** (`lib/sky.js`, `lib/sky-layout.js`, `components/SkyCanvas.js`): each book is joined to the few it shares the most tags with (rare tags count more), worked out when needed rather than stored, so a tag held by a hundred books makes a few threads per book, not thousands of rows. The layout (d3-force) runs in a Web Worker, is deterministic, and keeps every star that already has a place exactly where it was; only new books are settled, near the books they are joined to. The sky is drawn on a canvas with a camera that moves without going through React (a thousand books draw in a few milliseconds per frame), and works from the keyboard: Tab into it, arrow keys move between stars, Enter opens one, `/` searches, `+`/`-` zoom, `0` fits everything.
- **Migrations that are not run yet** never break a page: `lib/db.js` (`isMissingRelation`) recognises the database saying a table, column or function is missing, and the code falls back.

## Design

Two worlds that join up: the **night** (a pink moon, a cottage with a lit window, your books as stars joined by threads) and the **day** (blush paper, ink, thin wooden ledges under your books).

- `app/globals.css` is the whole design system: tokens at the top, then layout, components, the night scene, the constellation page, motion, and responsive rules.
- `components/NightScene.js` is the signature scene used on the landing page, sign-in, the signed-in home and the 404 page. It reacts to the pointer and scrolling, and pauses itself when off screen.
- Everything respects `prefers-reduced-motion`.

## Review mode (development only)

To look at every signed-in screen without logging in or touching Supabase, run the dev server and open `/mock`, then choose:

- **Enter with sample data**: fourteen books, inscriptions, shelves and a catalogue to search (with several editions of some books).
- **Enter as a brand new reader**: an empty account, for first-run screens.
- **Enter with 1,000 books**: a big library, to try paging, search, bulk changes and the sky at size.

Changes are kept in memory only, and **Leave review mode** switches it off. It is blocked in production: `/mock` returns 404, its sample data is not part of the production bundle, and the login bypass in `proxy.js` is guarded by `NODE_ENV`. In the browser console, `window.__bvMockFail = ['/api/analytics']` makes those calls fail and `window.__bvMockDelay = 5000` slows every call, to see error and loading screens.

## Tests

`npm test` runs the unit tests (`node --test`). They cover the pure logic (search ranking, library queries, tag and thread logic, layout, optimistic updates, imports) and the server code against an in-memory stand-in for Supabase (`tests/helpers/fake-supabase.mjs`). `npm run typecheck` checks the files marked `// @ts-check` with the shapes in `lib/types.js`. CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and a build on every push, and Lighthouse on the public pages.

## Notes

- Rate limiting is in memory per server instance. Use a shared store if you deploy several instances.
- `proxy.js` is Next 16's replacement for `middleware.js`.
- Open Library is asked politely: a short timeout, a descriptive `User-Agent`, and results cached for a reader's next search.
