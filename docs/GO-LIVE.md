# Going live

The code is ready for a real launch. These are the steps that need your accounts, your domain or your
database, so they cannot be done from the repository. Do them in this order.

## 1. Clerk: move from the development instance to a production one

Right now the site runs on Clerk **development** keys (`pk_test_…`). That is why the sign-in card says
"Development mode", why a first visit is bounced through `clerk.accounts.dev`, and why sessions are
less robust. Development keys are not meant for the public.

1. In the Clerk dashboard, create a **Production** instance. Clerk asks for a domain you own.
2. Add the DNS records Clerk lists (CNAMEs for the frontend API, accounts and mail) at your registrar.
3. **Google sign-in needs your own OAuth client in production.** In Google Cloud Console create an
   OAuth client (type "Web application"), add the redirect URI Clerk shows you, then paste the client ID
   and secret into Clerk under *User & authentication → Social connections → Google*.
4. Copy the production `pk_live_…` and `sk_live_…` keys into Vercel (*Settings → Environment Variables*,
   Production scope) as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
5. **Re-link Supabase to the production instance.** In Clerk, activate the Supabase integration for the
   production instance. In Supabase (*Authentication → Sign In / Up → Third-Party Auth*) add Clerk with the
   production instance's domain. The development domain you added earlier will not accept production tokens.
6. Optional: in Clerk's *Paths*, check sign-in and sign-up point to `/sign-in` and `/sign-up` and that
   "after sign-in" is `/dashboard`.

## 2. Domain

1. Add your domain in Vercel (*Settings → Domains*).
2. Set `NEXT_PUBLIC_SITE_URL=https://your-domain` (no trailing slash). Share previews, the sitemap and
   `robots.txt` use it. Until then they use the `*.vercel.app` production URL automatically.
3. Optional: set `NEXT_PUBLIC_CONTACT_EMAIL` to show an email address on the privacy page.

## 3. Put the functions next to the database

Vercel runs functions in one region (`iad1`, US East, by default). If your Supabase project is in
another part of the world, every API call crosses an ocean and the app feels slow.

1. In Supabase: *Project Settings → General → Region*.
2. Pick the nearest Vercel region and add a `vercel.json` at the project root:

   ```json
   { "regions": ["bom1"] }
   ```

   | Supabase region | Vercel region |
   | --- | --- |
   | ap-south-1 (Mumbai) | `bom1` |
   | ap-southeast-1 (Singapore) | `sin1` |
   | ap-southeast-2 (Sydney) | `syd1` |
   | eu-west-1 (Ireland) | `dub1` |
   | eu-west-2 (London) | `lhr1` |
   | eu-central-1 (Frankfurt) | `fra1` |
   | us-east-1 (N. Virginia) | `iad1` |
   | us-west-1 (N. California) | `sfo1` |
   | sa-east-1 (São Paulo) | `gru1` |

## 4. Database migrations

Run each file in the Supabase SQL Editor, in order. All are safe to run more than once.

1. `supabase/schema.sql`
2. `supabase/rls_policies.sql`
3. `supabase/migrations/002_backend_hardening.sql`
4. `supabase/migrations/003_book_tags.sql`: quick tags on a book.
5. `supabase/migrations/004_import_and_journal_search.sql`: undo for a Goodreads import, fast search of inscriptions.
6. `supabase/migrations/005_search_and_editions.sql`: ranked search that ignores accents ("bronte" finds "Brontë"), and the publisher, language and popularity of each edition.
7. `supabase/migrations/006_sky_layout.sql`: the constellation remembers where each star was put.
8. Any later `supabase/migrations/00N_*.sql` (they are added with the features that need them).

The app runs without 003 to 006 (each feature simply waits for its migration), but run them before you invite anyone.

## 5. Environment variables on Vercel

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Production keys (step 1) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | From Supabase *Project Settings → API* |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Never prefix with `NEXT_PUBLIC_` |
| `GOOGLE_BOOKS_API_KEY` | Free quota is about 1,000 requests a day, and one batch of search results uses two (about 500 searches). Open Library, which needs no key, answers beside it, and what is found is cached to spare the quota |
| `NEXT_PUBLIC_SITE_URL` | Optional until you have a domain |

Speed Insights is switched on in code and starts reporting once it is enabled for the project in Vercel
(*Speed Insights → Enable*).

## 6. After the first deploy

- [ ] `/` loads and shows no "Development mode" anywhere.
- [ ] Sign in with Google, land on the dashboard, add a book, log pages, write an inscription.
- [ ] Sign out, and open `/dashboard` in a private window: it should send you to sign in.
- [ ] `/robots.txt`, `/sitemap.xml` and `/manifest.webmanifest` open.
- [ ] Paste the site into a chat app and check the share preview (a pink moon with the name).
- [ ] On the profile page, **Download my data** saves a file. (Try **Delete my account** only on a throwaway account.)

## Keeping it healthy

- **Clerk scripts are pinned** (`next.config.mjs`, 6.38.0 and 1.39.0) so browsers can cache them for a year.
  To move to a newer version, find the current one with
  `curl -sI https://<your-clerk-frontend-api>/npm/@clerk/clerk-js@6/dist/clerk.browser.js | grep -i location`
  and set `NEXT_PUBLIC_CLERK_JS_VERSION` (and `NEXT_PUBLIC_CLERK_UI_VERSION`) in Vercel, or edit the defaults.
- **CI** (`.github/workflows/ci.yml`) lints, type-checks, tests and builds on every push. A second job runs Lighthouse on
  the landing and privacy pages and fails the run if accessibility, best-practices or SEO drop below 0.95
  (performance only warns below 0.8).
