create table if not exists public.youtube_schedule_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  production_id uuid not null references public.productions(id) on delete cascade,
  youtube_video_id text not null,
  youtube_url text not null,
  title text not null,
  publish_at timestamptz not null,
  timezone text not null default 'America/New_York',
  privacy_status text not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youtube_schedule_notes_user_production_key unique (user_id, production_id),
  constraint youtube_schedule_notes_video_id_key unique (youtube_video_id)
);

create index if not exists youtube_schedule_notes_user_publish_at_idx
  on public.youtube_schedule_notes (user_id, publish_at asc);

create index if not exists youtube_schedule_notes_production_id_idx
  on public.youtube_schedule_notes (production_id);

alter table public.youtube_schedule_notes enable row level security;

create policy "Users can read their own YouTube schedule notes"
  on public.youtube_schedule_notes for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own YouTube schedule notes"
  on public.youtube_schedule_notes for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own YouTube schedule notes"
  on public.youtube_schedule_notes for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.youtube_schedule_notes to authenticated;
