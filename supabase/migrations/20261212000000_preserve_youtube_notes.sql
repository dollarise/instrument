-- Keep publication history independent from production asset retention.
-- A production can be deleted after upload while its YouTube note remains.
alter table public.youtube_schedule_notes
  alter column production_id drop not null;

alter table public.youtube_schedule_notes
  drop constraint if exists youtube_schedule_notes_production_id_fkey;

alter table public.youtube_schedule_notes
  add constraint youtube_schedule_notes_production_id_fkey
  foreign key (production_id) references public.productions(id) on delete set null;
