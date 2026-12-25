-- Android assistant recording duration verification fields
alter table public.call_records
  add column if not exists recording_duration_seconds integer,
  add column if not exists duration_match boolean,
  add column if not exists points_percent integer not null default 50;

alter table public.call_records drop constraint if exists call_records_points_percent_check;
alter table public.call_records add constraint call_records_points_percent_check check (points_percent in (50, 100));
