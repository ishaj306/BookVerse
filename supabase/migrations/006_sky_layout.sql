-- ============================================================
-- BookVerse — 006 the sky stays where it was
-- Run in the Supabase SQL Editor after 005. Safe to run more than once.
--
-- Each reader's constellation remembers where every star was placed, so the sky
-- looks the same on every visit, and a book added later is placed among the old
-- ones instead of everything being laid out again.
-- The column holds { "v": 1, "positions": { "<book id>": [x, y], ... }, "saved_at": "..." }.
-- It is part of the reader's own row in `users`, which the existing policies
-- already restrict to its owner.
-- ============================================================

alter table users add column if not exists sky_layout jsonb;

-- A reader cannot fill the database with one value: a thousand books take about 40 KB.
do $$ begin
  alter table users add constraint users_sky_layout_size
    check (sky_layout is null or pg_column_size(sky_layout) <= 500000);
exception when duplicate_object then null; end $$;
