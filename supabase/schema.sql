-- ==============================================================================
-- Schema: UpWORD TOEIC Vocabulary System
-- ==============================================================================

-- Enable UUID extension if not already enabled
create extension if not exists "uuid-ossp";

-- 1. Create table vocabularies
create table if not exists public.vocabularies (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    word text not null,
    phonetic text,
    audio_url text,
    part_of_speech text,
    meaning_vi text not null,
    meanings_vi jsonb not null default '[]'::jsonb,
    toeic_context_meaning text,
    context_sentence text,
    source_url text,
    word_family jsonb default '[]'::jsonb,
    collocations jsonb default '[]'::jsonb,
    synonyms jsonb default '[]'::jsonb,
    repetitions int not null default 0,
    interval int not null default 0,
    ease_factor float not null default 2.5,
    wrong_count int not null default 0,
    last_rating text,
    next_review_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

alter table public.vocabularies
    add column if not exists meanings_vi jsonb not null default '[]'::jsonb;

-- 2. Create unique index to prevent duplicate words per user (case-insensitive)
create unique index if not exists vocabularies_user_id_lower_word_idx 
    on public.vocabularies (user_id, lower(word));

-- Additional index for quick queries on SRS review due date
create index if not exists vocabularies_user_id_next_review_idx 
    on public.vocabularies (user_id, next_review_at);

-- 3. Enable Row Level Security (RLS)
alter table public.vocabularies enable row level security;

-- 4. Full RLS Policies: only owner (auth.uid() = user_id) can SELECT, INSERT, UPDATE, DELETE
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.vocabularies to authenticated;

drop policy if exists "Users can view their own vocabularies" on public.vocabularies;
create policy "Users can view their own vocabularies"
    on public.vocabularies
    for select
    using (auth.uid() = user_id);

drop policy if exists "Users can insert their own vocabularies" on public.vocabularies;
create policy "Users can insert their own vocabularies"
    on public.vocabularies
    for insert
    with check (auth.uid() = user_id);

drop policy if exists "Users can update their own vocabularies" on public.vocabularies;
create policy "Users can update their own vocabularies"
    on public.vocabularies
    for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own vocabularies" on public.vocabularies;
create policy "Users can delete their own vocabularies"
    on public.vocabularies
    for delete
    using (auth.uid() = user_id);

ALTER TABLE vocabularies ADD COLUMN IF NOT EXISTS wrong_count int DEFAULT 0;
ALTER TABLE public.vocabularies ADD COLUMN IF NOT EXISTS last_rating text;

create index if not exists vocabularies_user_id_last_rating_idx
    on public.vocabularies (user_id, last_rating, next_review_at);
