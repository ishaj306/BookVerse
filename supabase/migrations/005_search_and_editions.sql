-- ============================================================
-- BookVerse — 005 better search, and what tells one edition from another
-- Run in the Supabase SQL Editor after 004. Safe to run more than once.
--
-- 1. The shared book cache keeps a few more facts about each edition: its
--    publisher, language and subtitle, and how many readers the catalogues know
--    of it (used only to put well-known books first).
-- 2. Searching ignores accents and capitals: "bronte" finds "Brontë". Each book
--    keeps a plain-text copy of its title and author (search_text) for that.
-- 3. search_books(q, lim) finds the books already saved that match a search,
--    best matches first, using a trigram index. It copes with a misspelling
--    ("frankenstien") and with a word from the middle of a long title.
-- ============================================================

-- 1. edition facts
alter table book_cache add column if not exists subtitle text;
alter table book_cache add column if not exists publisher text;
alter table book_cache add column if not exists language text;
alter table book_cache add column if not exists popularity int;

-- 2. accent-blind search text
create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- unaccent() is only "stable", which an index or a stored column cannot use;
-- this wrapper is safe to call immutable because the accent rules never change.
create or replace function bv_plain(t text)
returns text
language sql
immutable
parallel safe
set search_path = public, extensions
as $$ select lower(unaccent('unaccent', coalesce(t, ''))) $$;

alter table book_cache add column if not exists search_text text;

create or replace function book_cache_search_text()
returns trigger
language plpgsql
as $$
begin
  new.search_text := bv_plain(coalesce(new.title, '') || ' ' || coalesce(new.author, ''));
  return new;
end;
$$;

drop trigger if exists trg_book_cache_search_text on book_cache;
create trigger trg_book_cache_search_text
  before insert or update of title, author on book_cache
  for each row execute function book_cache_search_text();

update book_cache
   set search_text = bv_plain(coalesce(title, '') || ' ' || coalesce(author, ''))
 where search_text is null;

create index if not exists idx_book_cache_search_trgm
  on book_cache using gin (search_text gin_trgm_ops);

-- 3. ranked search over the saved books
create or replace function search_books(q text, lim int default 40)
returns setof book_cache
language plpgsql
stable
set search_path = public, extensions
-- A little stricter than the default 0.6, which lets "dune" match the "du" of "du Maurier".
set pg_trgm.word_similarity_threshold = '0.65'
as $$
declare
  term text := btrim(bv_plain(q));
  escaped text;
  pattern text;
begin
  if length(term) < 2 then
    return;
  end if;

  -- The search is plain text: % and _ in it must not act as wildcards.
  escaped := replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_');
  pattern := '%' || escaped || '%';

  return query
    select b.*
    from book_cache b
    where b.search_text ilike pattern
       or term <% b.search_text
    order by (b.search_text like escaped || ' %') desc,  -- a title that begins with the search comes first
             word_similarity(term, b.search_text) desc,
             b.popularity desc nulls last,
             length(b.search_text),
             b.title
    limit least(greatest(coalesce(lim, 40), 1), 100);
end;
$$;
