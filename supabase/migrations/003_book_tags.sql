-- ============================================================
-- BookVerse — 003 quick tags
-- Run in the Supabase SQL Editor after 002. Safe to run more than once.
--
-- Until now a tag could only exist inside an inscription, so joining two books
-- meant writing something about both. A book can now carry tags of its own
-- (a "quick tag", one tap on a book's page), and a book's tags are those plus
-- the tags on its inscriptions.
-- ============================================================

create table if not exists book_tags (
  user_id text not null references users(id) on delete cascade,
  book_id uuid not null references book_cache(id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 40 and tag = lower(tag)),
  created_at timestamptz not null default now(),
  primary key (user_id, book_id, tag)
);

-- "Which of my books have this tag?" and "what are my tags?"
create index if not exists idx_book_tags_user_tag on book_tags (user_id, tag);
create index if not exists idx_book_tags_user_book on book_tags (user_id, book_id);

alter table book_tags enable row level security;

drop policy if exists "book_tags_select_own" on book_tags;
create policy "book_tags_select_own"
  on book_tags for select
  to authenticated
  using ((auth.jwt() ->> 'sub') = user_id);

drop policy if exists "book_tags_insert_own" on book_tags;
create policy "book_tags_insert_own"
  on book_tags for insert
  to authenticated
  with check ((auth.jwt() ->> 'sub') = user_id);

drop policy if exists "book_tags_delete_own" on book_tags;
create policy "book_tags_delete_own"
  on book_tags for delete
  to authenticated
  using ((auth.jwt() ->> 'sub') = user_id);
-- No update policy on purpose: a tag is added or removed, never edited in place.
