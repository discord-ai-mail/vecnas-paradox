-- =============================================================================
-- Vecna's Paradox (AF2K27) — New Event Supabase Schema, RLS & Realtime
-- Run this script once in your dedicated Event Supabase SQL Editor.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. Roster Cache (synced from read-only AF2K27 Registry DB)
create table if not exists public.roster_cache (
  id uuid primary key default gen_random_uuid(),
  reg_ref text not null unique,
  source_type text not null check (source_type in ('ONLINE', 'ONSPOT')),
  display_name text not null,
  email text,
  college text,
  team_members jsonb not null default '[]'::jsonb,
  synced_at timestamptz not null default now()
);

create index if not exists idx_roster_cache_email on public.roster_cache (lower(email));
create index if not exists idx_roster_cache_name on public.roster_cache (lower(display_name));

-- 2. Event Rounds (Round 1 & Round 2)
create table if not exists public.event_rounds (
  id uuid primary key default gen_random_uuid(),
  round_number integer not null unique check (round_number in (1, 2)),
  title text not null,
  purpose_type text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'paused', 'closed')),
  start_time timestamptz,
  end_time timestamptz,
  duration_seconds integer not null default 1800 check (duration_seconds >= 60 and duration_seconds <= 14400),
  remaining_on_pause integer,
  updated_at timestamptz not null default now()
);

-- 3. Round Questions (Dynamic Form Builder — starts blank)
create table if not exists public.round_questions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.event_rounds(id) on delete cascade,
  order_index integer not null default 0,
  question_type text not null check (question_type in ('mcq', 'short_text', 'long_text', 'cipher', 'file_upload')),
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  points integer not null default 10 check (points >= 0 and points <= 1000),
  is_required boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_round_questions_round_order on public.round_questions (round_id, order_index);

-- 4. Participant Sessions (Live Lobby + Escape Track + Projector Radar)
create table if not exists public.participant_sessions (
  id uuid primary key default gen_random_uuid(),
  roster_id uuid references public.roster_cache(id) on delete set null,
  participant_name text not null,
  avatar_character text not null check (avatar_character in ('Max', 'Eleven', 'Dustin', 'Eddie', 'Steve', 'Lucas', 'Hopper', 'Mike')),
  round_id uuid not null references public.event_rounds(id) on delete cascade,
  current_q_index integer not null default 0,
  answered_count integer not null default 0,
  idle_hesitation boolean not null default false,
  last_active_at timestamptz not null default now(),
  submitted_at timestamptz,
  escape_status text not null default 'in_lobby' check (escape_status in ('in_lobby', 'running', 'escaped_real_world', 'trapped_upside_down'))
);

create index if not exists idx_participant_sessions_round on public.participant_sessions (round_id);

-- 5. Submissions (Answers + Drive Backup Tracking)
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.participant_sessions(id) on delete cascade,
  round_id uuid not null references public.event_rounds(id) on delete cascade,
  participant_name text not null,
  answers jsonb not null default '{}'::jsonb,
  file_urls text[] not null default '{}',
  time_taken_seconds integer not null default 0,
  drive_synced boolean not null default false,
  submitted_at timestamptz not null default now()
);

create index if not exists idx_submissions_round on public.submissions (round_id);
create index if not exists idx_submissions_unsynced on public.submissions (drive_synced) where drive_synced = false;

-- 6. Live Incident Ticker Feed (optional persisted log for Projector Mode)
create table if not exists public.event_incidents (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('join', 'escape', 'trapped', 'timer', 'hesitation', 'sync')),
  message text not null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- Safe Column Migrations (safe to re-run on older databases)
-- =============================================================================
alter table public.event_rounds add column if not exists remaining_on_pause integer;
alter table public.participant_sessions add column if not exists answered_count integer not null default 0;
alter table public.participant_sessions add column if not exists idle_hesitation boolean not null default false;
alter table public.submissions add column if not exists submitted_at timestamptz not null default now();

-- =============================================================================
-- Seed Blank Initial Rounds (Zero pre-loaded questions)
-- =============================================================================
insert into public.event_rounds (round_number, title, purpose_type, status, duration_seconds)
values
  (1, 'Round 1', 'Configure round purpose in Admin Console', 'scheduled', 1800),
  (2, 'Round 2', 'Configure round purpose in Admin Console', 'scheduled', 1800)
on conflict (round_number) do nothing;

-- =============================================================================
-- Row Level Security (RLS)
-- NOTE: Because Head Admin authenticates against the separate AF2K27 Registry
-- Supabase project, tighten write policies below to match your Edge Function or
-- synced Head JWT claim / service proxy before exposing to untrusted public traffic.
-- =============================================================================
alter table public.roster_cache enable row level security;
alter table public.event_rounds enable row level security;
alter table public.round_questions enable row level security;
alter table public.participant_sessions enable row level security;
alter table public.submissions enable row level security;
alter table public.event_incidents enable row level security;

-- Read policies (public event screens, lobby, arena, projector)
drop policy if exists "Public read event rounds" on public.event_rounds;
create policy "Public read event rounds" on public.event_rounds for select using (true);
drop policy if exists "Public read questions when live or configured" on public.round_questions;
create policy "Public read questions when live or configured" on public.round_questions for select using (true);
drop policy if exists "Public read participant sessions" on public.participant_sessions;
create policy "Public read participant sessions" on public.participant_sessions for select using (true);
drop policy if exists "Public read incidents" on public.event_incidents;
create policy "Public read incidents" on public.event_incidents for select using (true);
drop policy if exists "Lookup roster entries" on public.roster_cache;
create policy "Lookup roster entries" on public.roster_cache for select using (true);

-- Participant session lifecycle policies
drop policy if exists "Insert participant session" on public.participant_sessions;
create policy "Insert participant session" on public.participant_sessions for insert with check (true);
drop policy if exists "Update participant session" on public.participant_sessions;
create policy "Update participant session" on public.participant_sessions for update using (true) with check (true);

-- Submissions policies
drop policy if exists "Insert submission" on public.submissions;
create policy "Insert submission" on public.submissions for insert with check (true);
drop policy if exists "Read submissions" on public.submissions;
create policy "Read submissions" on public.submissions for select using (true);
drop policy if exists "Update drive_synced flag" on public.submissions;
create policy "Update drive_synced flag" on public.submissions for update using (true) with check (true);

-- Admin console mutation policies (replace with JWT/Edge check if sharing keys publicly)
drop policy if exists "Manage roster cache" on public.roster_cache;
create policy "Manage roster cache" on public.roster_cache for all using (true) with check (true);
drop policy if exists "Manage event rounds" on public.event_rounds;
create policy "Manage event rounds" on public.event_rounds for all using (true) with check (true);
drop policy if exists "Manage round questions" on public.round_questions;
create policy "Manage round questions" on public.round_questions for all using (true) with check (true);
drop policy if exists "Insert event incidents" on public.event_incidents;
create policy "Insert event incidents" on public.event_incidents for insert with check (true);

-- =============================================================================
-- Realtime Publication (required for instant Arena / Admin / Projector updates)
-- =============================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'event_rounds'
  ) then
    alter publication supabase_realtime add table public.event_rounds;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'participant_sessions'
  ) then
    alter publication supabase_realtime add table public.participant_sessions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'event_incidents'
  ) then
    alter publication supabase_realtime add table public.event_incidents;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'round_questions'
  ) then
    alter publication supabase_realtime add table public.round_questions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'submissions'
  ) then
    alter publication supabase_realtime add table public.submissions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'roster_cache'
  ) then
    alter publication supabase_realtime add table public.roster_cache;
  end if;
end
$$;
