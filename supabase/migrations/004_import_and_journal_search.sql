-- ============================================================
-- BookVerse — 004 import undo and journal search
-- Run in the Supabase SQL Editor after 003. Safe to run more than once.
--
-- 1. Everything a Goodreads import creates is stamped with the import's id, so
--    one tap can take the whole import back.
-- 2. Searching your inscriptions for a word or part of a word uses trigram
--    indexes (pg_trgm was enabled in 002), so it stays quick as the journal grows.
-- ============================================================

do $$
begin
  if to_regclass('public.book_tags') is null then
    raise exception 'Run 003_book_tags.sql first.';
  end if;
end $$;

-- 1. import ids
alter table user_books add column if not exists import_id uuid;
alter table journal_entries add column if not exists import_id uuid;
alter table book_tags add column if not exists import_id uuid;

create index if not exists idx_user_books_import on user_books (user_id, import_id) where import_id is not null;
create index if not exists idx_journal_entries_import on journal_entries (user_id, import_id) where import_id is not null;
create index if not exists idx_book_tags_import on book_tags (user_id, import_id) where import_id is not null;

-- 2. journal search
create extension if not exists pg_trgm;

create index if not exists idx_journal_entries_content_trgm on journal_entries using gin (content gin_trgm_ops);
create index if not exists idx_journal_entries_quote_trgm on journal_entries using gin (quote gin_trgm_ops);
