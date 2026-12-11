-- Tournaments: a league of teams with their squads, fixtures that are ordinary matches, and
-- the rules that turn results into a table. Plan: docs/plans/v0.2-league.md; ADR 0016.
-- Standings are never stored: the app computes them from match snapshots with the engine.

-- ─── Tables ──────────────────────────────────────────────────────────────────
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- The public link: /t/<slug>.
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$'),
  owner_id uuid not null references auth.users (id) default auth.uid(),
  -- The default Playing Conditions; each fixture takes a copy, frozen again at the toss.
  playing_conditions jsonb not null,
  -- Tournament Rules (packages/schema/src/tournament-rules.ts), validated by Zod in the app.
  rules jsonb not null,
  -- Draws of lots the organizer has made: [[teamId, …], …], first = placed highest.
  draws jsonb not null default '[]' check (jsonb_typeof(draws) = 'array'),
  status text not null default 'draft' check (status in ('draft', 'live', 'completed')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  starts_on date,
  ends_on date,
  ground text check (char_length(ground) <= 120),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- A tournament is played in stages: a league now, knockouts in v0.4.
create table public.stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  kind text not null default 'league' check (kind in ('league')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order int not null default 0,
  -- League: 1 = everyone plays everyone once, 2 = twice (home and away).
  rounds int not null default 1 check (rounds between 1 and 2),
  created_at timestamptz not null default now()
);

-- A league without groups has one group.
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.stages (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order int not null default 0
);

create table public.tournament_teams (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  group_id uuid references public.groups (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (tournament_id, team_id)
);

-- Tournament squads: who may play for a team in this tournament.
create table public.tournament_players (
  tournament_id uuid not null,
  team_id uuid not null,
  player_id uuid not null references public.players (id),
  added_at timestamptz not null default now(),
  primary key (tournament_id, team_id, player_id),
  foreign key (tournament_id, team_id)
    references public.tournament_teams (tournament_id, team_id) on delete cascade
);

-- Fixtures are matches. All nullable: quick matches are unchanged.
alter table public.matches
  add column tournament_id uuid references public.tournaments (id),
  add column stage_id uuid references public.stages (id),
  add column group_id uuid references public.groups (id),
  add column round int check (round >= 1),
  add column match_number int check (match_number >= 1);

create index stages_tournament_idx on public.stages (tournament_id);
create index groups_stage_idx on public.groups (stage_id);
create index tournament_teams_team_idx on public.tournament_teams (team_id);
create index tournament_teams_group_idx on public.tournament_teams (group_id);
create index tournament_players_player_idx on public.tournament_players (tournament_id, player_id);
create index tournaments_owner_idx on public.tournaments (owner_id);
create index matches_tournament_idx on public.matches (tournament_id, match_number);
create index matches_stage_idx on public.matches (stage_id);
create index matches_group_idx on public.matches (group_id);

-- ─── Squad checks ────────────────────────────────────────────────────────────
-- A tournament squad comes from the team's own squad, and with `oneTeamPerPlayer` (on unless
-- the rules say false) a player is in only one team's squad. The tournament row is locked so
-- two phones adding the same player at once can't both succeed.
create function public.check_tournament_player() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rules jsonb;
begin
  select rules into v_rules from public.tournaments where id = new.tournament_id for update;
  if not exists (
    select 1 from public.team_players where team_id = new.team_id and player_id = new.player_id
  ) then
    raise exception 'Add the player to the team''s squad first' using errcode = '22023';
  end if;
  if coalesce(v_rules ->> 'oneTeamPerPlayer', 'true') <> 'false' and exists (
    select 1 from public.tournament_players
    where tournament_id = new.tournament_id and player_id = new.player_id
      and team_id <> new.team_id
  ) then
    raise exception 'This player is already in another team''s squad in this tournament'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

create trigger tournament_players_check
  before insert or update on public.tournament_players
  for each row execute function public.check_tournament_player();

-- ─── Row Level Security ──────────────────────────────────────────────────────
alter table public.tournaments enable row level security;
alter table public.stages enable row level security;
alter table public.groups enable row level security;
alter table public.tournament_teams enable row level security;
alter table public.tournament_players enable row level security;

create function public.can_read_tournament(p_tournament_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id and (t.visibility = 'public' or t.owner_id = auth.uid())
  );
$$;

create function public.owns_tournament(p_tournament_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournaments t where t.id = p_tournament_id and t.owner_id = auth.uid()
  );
$$;

revoke execute on function public.check_tournament_player from public, anon, authenticated;

-- v0.2: everyone reads public tournaments; only the owner writes (team roles come in #71).
create policy "tournaments: read" on public.tournaments
  for select using (public.can_read_tournament(id));
create policy "tournaments: create own" on public.tournaments
  for insert with check (owner_id = auth.uid());
create policy "tournaments: owner updates" on public.tournaments
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "stages: read" on public.stages
  for select using (public.can_read_tournament(tournament_id));
create policy "stages: owner manages" on public.stages
  for all using (public.owns_tournament(tournament_id))
  with check (public.owns_tournament(tournament_id));

create policy "groups: read" on public.groups
  for select using (
    exists (select 1 from public.stages s where s.id = stage_id and public.can_read_tournament(s.tournament_id))
  );
create policy "groups: owner manages" on public.groups
  for all using (
    exists (select 1 from public.stages s where s.id = stage_id and public.owns_tournament(s.tournament_id))
  )
  with check (
    exists (select 1 from public.stages s where s.id = stage_id and public.owns_tournament(s.tournament_id))
  );

-- In v0.2 the organizer enters the tournament with teams they set up themselves.
create policy "tournament_teams: read" on public.tournament_teams
  for select using (public.can_read_tournament(tournament_id));
create policy "tournament_teams: owner adds own teams" on public.tournament_teams
  for insert with check (
    public.owns_tournament(tournament_id)
    and exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );
create policy "tournament_teams: owner updates" on public.tournament_teams
  for update using (public.owns_tournament(tournament_id))
  with check (public.owns_tournament(tournament_id));
create policy "tournament_teams: owner removes" on public.tournament_teams
  for delete using (public.owns_tournament(tournament_id));

create policy "tournament_players: read" on public.tournament_players
  for select using (public.can_read_tournament(tournament_id));
create policy "tournament_players: owner adds" on public.tournament_players
  for insert with check (public.owns_tournament(tournament_id));
create policy "tournament_players: owner removes" on public.tournament_players
  for delete using (public.owns_tournament(tournament_id));

-- A fixture nobody has started can be removed by its creator; anything with a toss stays.
create policy "matches: creator removes unstarted fixture" on public.matches
  for delete using (
    created_by = auth.uid() and tournament_id is not null and toss is null
    and status = 'scheduled'
  );

-- ─── Functions ───────────────────────────────────────────────────────────────
-- A tournament with its league stage and one group, in one transaction.
create function public.create_tournament(
  p_name text,
  p_slug text,
  p_playing_conditions jsonb,
  p_rules jsonb,
  p_visibility text default 'public',
  p_rounds int default 1,
  p_starts_on date default null,
  p_ends_on date default null,
  p_ground text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_tournament_id uuid := gen_random_uuid();
  v_stage_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'Sign in to create a tournament' using errcode = '42501';
  end if;
  if (p_playing_conditions ->> 'playersPerSide') is null then
    raise exception 'Playing Conditions need playersPerSide' using errcode = '22023';
  end if;
  if (p_rules ->> 'schemaVersion') is null then
    raise exception 'Tournament rules need a schemaVersion' using errcode = '22023';
  end if;
  if exists (select 1 from public.tournaments where slug = p_slug) then
    raise exception 'That link is taken: pick another' using errcode = '23505';
  end if;

  insert into public.tournaments
    (id, name, slug, playing_conditions, rules, visibility, starts_on, ends_on, ground)
  values
    (v_tournament_id, btrim(p_name), p_slug, p_playing_conditions, p_rules, p_visibility,
     p_starts_on, p_ends_on, nullif(btrim(p_ground), ''));
  insert into public.stages (id, tournament_id, kind, name, rounds)
  values (v_stage_id, v_tournament_id, 'league', 'League', p_rounds);
  insert into public.groups (stage_id, name) values (v_stage_id, 'League');
  return v_tournament_id;
end;
$$;

-- Fixtures for a stage, as the app generated them (engine `roundRobin`) or as the organizer
-- added them: [{"home": uuid, "away": uuid, "round": int, "matchNumber": int,
-- "scheduledAt": timestamptz | null, "ground": text | null}]. Each becomes a scheduled match
-- with the tournament's Playing Conditions and visibility, and no toss yet.
create function public.add_fixtures(p_stage_id uuid, p_fixtures jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_stage public.stages%rowtype;
  v_tournament public.tournaments%rowtype;
  v_group_id uuid;
  v_fixture jsonb;
  v_count int := 0;
begin
  select * into v_stage from public.stages where id = p_stage_id;
  if not found or not public.owns_tournament(v_stage.tournament_id) then
    raise exception 'Only the organizer can add fixtures' using errcode = '42501';
  end if;
  select * into v_tournament from public.tournaments where id = v_stage.tournament_id;
  select id into v_group_id from public.groups where stage_id = p_stage_id order by sort_order limit 1;
  if jsonb_typeof(p_fixtures) is distinct from 'array' then
    raise exception 'Fixtures must be a list' using errcode = '22023';
  end if;

  for v_fixture in select value from jsonb_array_elements(p_fixtures) loop
    if (v_fixture ->> 'home') = (v_fixture ->> 'away') then
      raise exception 'A team can''t play itself' using errcode = '22023';
    end if;
    if (
      select count(*) from public.tournament_teams
      where tournament_id = v_tournament.id
        and team_id in ((v_fixture ->> 'home')::uuid, (v_fixture ->> 'away')::uuid)
    ) <> 2 then
      raise exception 'Both teams must be in the tournament' using errcode = '22023';
    end if;
    insert into public.matches
      (home_team_id, away_team_id, playing_conditions, visibility, ground, scheduled_at,
       tournament_id, stage_id, group_id, round, match_number)
    values
      ((v_fixture ->> 'home')::uuid, (v_fixture ->> 'away')::uuid,
       v_tournament.playing_conditions, v_tournament.visibility,
       coalesce(nullif(btrim(v_fixture ->> 'ground'), ''), v_tournament.ground),
       (v_fixture ->> 'scheduledAt')::timestamptz,
       v_tournament.id, p_stage_id, v_group_id,
       (v_fixture ->> 'round')::int, (v_fixture ->> 'matchNumber')::int);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Start a fixture: the toss and both playing XIs, picked from the tournament squads. The
-- tournament's Playing Conditions are frozen onto the match again here, at the toss.
-- XIs and toss use the same shapes as create_match.
create function public.start_fixture(
  p_match_id uuid,
  p_toss jsonb,
  p_home_xi jsonb,
  p_away_xi jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_conditions jsonb;
  v_players_per_side int;
  v_side record;
  v_player uuid;
begin
  -- Ownership first: the row lock below only sees rows the caller may update.
  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.tournament_id is null then
    raise exception 'Fixture not found' using errcode = 'P0002';
  end if;
  if not public.owns_tournament(v_match.tournament_id) then
    raise exception 'Only the organizer can start this fixture' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if v_match.toss is not null or v_match.status <> 'scheduled' then
    raise exception 'This fixture has already started' using errcode = '22023';
  end if;
  if coalesce(p_toss ->> 'winner', '') not in ('home', 'away')
     or coalesce(p_toss ->> 'choice', '') not in ('bat', 'bowl')
  then
    raise exception 'Toss needs a winner (home or away) and a choice (bat or bowl)'
      using errcode = '22023';
  end if;

  select playing_conditions into v_conditions from public.tournaments where id = v_match.tournament_id;
  v_players_per_side := (v_conditions ->> 'playersPerSide')::int;

  for v_side in
    select v_match.home_team_id as team_id, p_home_xi as xi
    union all
    select v_match.away_team_id, p_away_xi
  loop
    if jsonb_typeof(v_side.xi -> 'players') is distinct from 'array'
       or jsonb_array_length(v_side.xi -> 'players') <> v_players_per_side
    then
      raise exception 'Each team needs exactly % players', v_players_per_side
        using errcode = '22023';
    end if;
    if (select count(distinct value) from jsonb_array_elements_text(v_side.xi -> 'players'))
       <> v_players_per_side
    then
      raise exception 'A player is picked twice' using errcode = '22023';
    end if;
    if not (v_side.xi -> 'players') ? coalesce(v_side.xi ->> 'captain', '') then
      raise exception 'The captain must be in the playing XI' using errcode = '22023';
    end if;
    if v_side.xi ->> 'keeper' is not null
       and not (v_side.xi -> 'players') ? (v_side.xi ->> 'keeper')
    then
      raise exception 'The keeper must be in the playing XI' using errcode = '22023';
    end if;
    for v_player in select value::uuid from jsonb_array_elements_text(v_side.xi -> 'players') loop
      if not exists (
        select 1 from public.tournament_players
        where tournament_id = v_match.tournament_id and team_id = v_side.team_id
          and player_id = v_player
      ) then
        raise exception 'Every player must be in their team''s tournament squad'
          using errcode = '22023';
      end if;
    end loop;
  end loop;

  if exists (
    select 1 from jsonb_array_elements_text(p_home_xi -> 'players') h
    join jsonb_array_elements_text(p_away_xi -> 'players') a on a.value = h.value
  ) then
    raise exception 'A player can only play for one team' using errcode = '22023';
  end if;

  update public.matches set toss = p_toss, playing_conditions = v_conditions where id = p_match_id;

  insert into public.match_players (match_id, team_id, player_id, is_captain, is_keeper)
  select p_match_id, s.team_id, p.value::uuid,
         p.value = s.xi ->> 'captain',
         p.value = coalesce(s.xi ->> 'keeper', '')
  from (
    select v_match.home_team_id as team_id, p_home_xi as xi
    union all
    select v_match.away_team_id, p_away_xi
  ) s
  cross join lateral jsonb_array_elements_text(s.xi -> 'players') p;
end;
$$;

revoke execute on function public.create_tournament from public, anon;
revoke execute on function public.add_fixtures from public, anon;
revoke execute on function public.start_fixture from public, anon;
grant execute on function public.create_tournament to authenticated;
grant execute on function public.add_fixtures to authenticated;
grant execute on function public.start_fixture to authenticated;
