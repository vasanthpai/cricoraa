-- Cricoraa v0.1 schema: single matches scored ball by ball.
-- Rule of the house: match_events is the source of truth; match_snapshots is a rebuildable cache.
-- Every table has Row Level Security enabled. Clients never write match_events directly:
-- the submit-events edge function validates with the engine and writes with the service role.

create extension if not exists pgcrypto;

-- ─── Profiles ────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Catalogue: system presets (admin-managed from v0.2) ─────────────────────
create table public.format_presets (
  key text primary key,
  name text not null,
  conditions jsonb not null,
  schema_version int not null default 1,
  status text not null default 'published' check (status in ('draft', 'published', 'retired')),
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

-- ─── Teams and players ───────────────────────────────────────────────────────
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  short_name text check (char_length(short_name) <= 6),
  logo_url text,
  owner_id uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  nickname text,
  batting_style text check (batting_style in ('right', 'left')),
  bowling_style text,
  profile_id uuid references public.profiles (id) on delete set null,
  owner_id uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ─── Matches ─────────────────────────────────────────────────────────────────
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  home_team_id uuid not null references public.teams (id),
  away_team_id uuid not null references public.teams (id),
  playing_conditions jsonb not null,
  conditions_version int not null default 1,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'live', 'completed', 'abandoned')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  toss jsonb,
  ground text,
  scheduled_at timestamptz,
  created_by uuid not null references auth.users (id) default auth.uid(),
  scorer_id uuid references auth.users (id),
  scorer_lock_expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  player_id uuid not null references public.players (id),
  is_captain boolean not null default false,
  is_keeper boolean not null default false,
  primary key (match_id, player_id)
);

-- Append-only event log. Undo/corrections are new events, never deletes.
create table public.match_events (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  seq int not null,
  client_id uuid not null,
  type text not null,
  payload jsonb not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (match_id, seq),
  unique (client_id)
);

-- Rebuildable cache of the replayed state, watched by viewers through Realtime.
create table public.match_snapshots (
  match_id uuid primary key references public.matches (id) on delete cascade,
  state jsonb not null,
  last_seq int not null,
  result jsonb,
  updated_at timestamptz not null default now()
);

create index match_events_match_seq_idx on public.match_events (match_id, seq);
create index matches_created_by_idx on public.matches (created_by);

-- ─── Row Level Security ──────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.format_presets enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.match_events enable row level security;
alter table public.match_snapshots enable row level security;

create function public.can_read_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id
      and (m.visibility = 'public' or m.created_by = auth.uid() or m.scorer_id = auth.uid())
  );
$$;

-- profiles
create policy "profiles: read own" on public.profiles for select using (id = auth.uid());
create policy "profiles: update own" on public.profiles for update using (id = auth.uid());

-- catalogue: readable by everyone; written only by the service role (admin tools)
create policy "presets: read published" on public.format_presets
  for select using (status = 'published');

-- teams and players: names are public; only the owner can change them
create policy "teams: read" on public.teams for select using (true);
create policy "teams: insert own" on public.teams for insert with check (owner_id = auth.uid());
create policy "teams: update own" on public.teams for update using (owner_id = auth.uid());
create policy "players: read" on public.players for select using (true);
create policy "players: insert own" on public.players for insert with check (owner_id = auth.uid());
create policy "players: update own" on public.players for update using (owner_id = auth.uid());

-- matches
create policy "matches: read public or own" on public.matches
  for select using (public.can_read_match(id));
create policy "matches: create" on public.matches
  for insert with check (created_by = auth.uid());
create policy "matches: creator updates" on public.matches
  for update using (created_by = auth.uid());

create policy "match_players: read" on public.match_players
  for select using (public.can_read_match(match_id));
create policy "match_players: creator manages" on public.match_players
  for all using (
    exists (select 1 from public.matches m where m.id = match_id and m.created_by = auth.uid())
  );

-- events and snapshots: read-only for clients; written by the edge function (service role)
create policy "events: read" on public.match_events
  for select using (public.can_read_match(match_id));
create policy "snapshots: read" on public.match_snapshots
  for select using (public.can_read_match(match_id));

-- ─── Realtime: viewers subscribe to snapshot changes ─────────────────────────
alter publication supabase_realtime add table public.match_snapshots;
