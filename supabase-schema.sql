-- BẾP BÁNH BA MỠ — Supabase SQL setup
create extension if not exists pgcrypto;
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  author text not null check (char_length(author) between 1 and 60),
  description text not null default '' check (char_length(description) <= 400),
  ingredients jsonb not null check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) between 1 and 60),
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 40),
  time_minutes integer check (time_minutes is null or time_minutes between 1 and 1440),
  image_url text check (image_url is null or char_length(image_url) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recipes_updated_at_idx on public.recipes(updated_at);
create index if not exists recipes_name_idx on public.recipes using gin (to_tsvector('simple', name));
alter table public.recipes enable row level security;
drop policy if exists "Anyone can read community recipes" on public.recipes;
create policy "Anyone can read community recipes" on public.recipes for select to anon, authenticated using (true);
drop policy if exists "Anyone can submit community recipes" on public.recipes;
create policy "Anyone can submit community recipes" on public.recipes for insert to anon, authenticated with check (
  char_length(trim(name)) between 2 and 100 and char_length(trim(author)) between 1 and 60
  and jsonb_typeof(ingredients)='array' and jsonb_array_length(ingredients) between 1 and 60
  and jsonb_typeof(steps)='array' and jsonb_array_length(steps) between 1 and 40
);
-- No public UPDATE or DELETE policy: instant publishing is allowed, but public edits/deletions are not.
-- updated_at is set on insert. If later you add admin editing, use a trusted server-side function to update it.
grant select, insert on public.recipes to anon, authenticated;
