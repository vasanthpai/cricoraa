-- Going through and knockouts (ADR 0017). The bracket itself is never stored: the engine works
-- it out from the stage's settings and the number of teams. Stored are the organizer's
-- decisions: who entered the knockout, when each match is planned, and who plays it.

alter table public.tournaments
  -- Only when the last match has no winner (tied or rained off) and the organizer decides.
  add column champion_team_id uuid references public.teams (id) on delete set null;

alter table public.matches
  -- The match's place in its stage's bracket, e.g. 'SF1' (engine knockoutMatches).
  add column bracket_key text check (bracket_key ~ '^[A-Z0-9]{1,8}$');
create unique index matches_bracket_key on public.matches (stage_id, bracket_key);

-- Teams confirmed for a knockout, in entry order: 1 was placed highest.
create table public.stage_entrants (
  tournament_id uuid not null,
  stage_id uuid not null,
  entrant int not null check (entrant between 1 and 16),
  team_id uuid not null,
  primary key (stage_id, entrant),
  unique (stage_id, team_id),
  foreign key (stage_id, tournament_id)
    references public.stages (id, tournament_id) on delete cascade,
  foreign key (tournament_id, team_id) references public.tournament_teams (tournament_id, team_id)
);
create index stage_entrants_team_idx on public.stage_entrants (tournament_id, team_id);

-- Date and ground of a knockout match whose teams aren't known yet. The match takes them over.
create table public.planned_matches (
  tournament_id uuid not null,
  stage_id uuid not null,
  bracket_key text not null check (bracket_key ~ '^[A-Z0-9]{1,8}$'),
  scheduled_at timestamptz,
  ground text check (char_length(ground) <= 120),
  primary key (stage_id, bracket_key),
  foreign key (stage_id, tournament_id)
    references public.stages (id, tournament_id) on delete cascade
);

-- ─── Row Level Security ──────────────────────────────────────────────────────
alter table public.stage_entrants enable row level security;
alter table public.planned_matches enable row level security;

create policy "stage_entrants: read" on public.stage_entrants
  for select using (public.can_read_tournament(tournament_id));
create policy "stage_entrants: owner adds" on public.stage_entrants
  for insert with check (public.owns_tournament(tournament_id));
-- Once there are matches the entrants are fixed, or the bracket would no longer fit them.
create policy "stage_entrants: owner removes before matches" on public.stage_entrants
  for delete using (
    public.owns_tournament(tournament_id)
    and not exists (select 1 from public.matches m where m.stage_id = stage_entrants.stage_id)
  );

create policy "planned_matches: read" on public.planned_matches
  for select using (public.can_read_tournament(tournament_id));
create policy "planned_matches: owner manages" on public.planned_matches
  for all using (public.owns_tournament(tournament_id))
  with check (public.owns_tournament(tournament_id));

-- ─── Functions ───────────────────────────────────────────────────────────────
-- The Playing Conditions a stage's matches are played under: its own or the tournament's. In a
-- knockout the stage says whether a tie goes to a super over.
create function public.stage_conditions(p_stage_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(s.playing_conditions, t.playing_conditions)
    || case when s.kind = 'knockout' then jsonb_build_object(
         'superOverOnTie', coalesce(s.settings ->> 'ifTied', 'superOver') = 'superOver')
       else '{}'::jsonb end
  from public.stages s join public.tournaments t on t.id = s.tournament_id
  where s.id = p_stage_id;
$$;

-- Makes knockout matches once both teams are known and the organizer confirmed them:
-- [{"key": "SF1", "home": uuid, "away": uuid, "matchNumber": int}].
create function public.add_knockout_matches(p_stage_id uuid, p_matches jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_stage public.stages%rowtype;
  v_tournament public.tournaments%rowtype;
  v_match jsonb;
  v_planned public.planned_matches%rowtype;
  v_home uuid;
  v_away uuid;
  v_count int := 0;
begin
  select * into v_stage from public.stages where id = p_stage_id;
  if not found or not public.owns_tournament(v_stage.tournament_id) then
    raise exception 'Only the organizer can make the matches' using errcode = '42501';
  end if;
  select * into v_tournament from public.tournaments where id = v_stage.tournament_id for update;
  if v_stage.kind <> 'knockout' then
    raise exception 'This stage is not a knockout' using errcode = '22023';
  end if;
  if jsonb_typeof(p_matches) is distinct from 'array' then
    raise exception 'Matches must be a list' using errcode = '22023';
  end if;

  for v_match in select value from jsonb_array_elements(p_matches) loop
    v_home := (v_match ->> 'home')::uuid;
    v_away := (v_match ->> 'away')::uuid;
    if v_home = v_away then
      raise exception 'A team can''t play itself' using errcode = '22023';
    end if;
    if (
      select count(*) from public.tournament_teams
      where tournament_id = v_tournament.id and team_id in (v_home, v_away)
    ) <> 2 then
      raise exception 'Both teams must be in the tournament' using errcode = '22023';
    end if;
    if coalesce(v_match ->> 'key', '') = '' then
      raise exception 'A knockout match needs its place in the bracket' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.matches
      where stage_id = p_stage_id and bracket_key = v_match ->> 'key'
    ) then
      raise exception 'This match has already been made' using errcode = '23505';
    end if;
    select * into v_planned from public.planned_matches
     where stage_id = p_stage_id and bracket_key = v_match ->> 'key';
    insert into public.matches
      (home_team_id, away_team_id, playing_conditions, visibility, ground, scheduled_at,
       tournament_id, stage_id, bracket_key, match_number)
    values
      (v_home, v_away, public.stage_conditions(p_stage_id), v_tournament.visibility,
       coalesce(v_planned.ground, v_tournament.ground), v_planned.scheduled_at,
       v_tournament.id, p_stage_id, v_match ->> 'key', (v_match ->> 'matchNumber')::int);
    v_count := v_count + 1;
  end loop;
  -- A straight knockout is under way once its first matches are made.
  update public.tournaments set status = 'live' where id = v_tournament.id and status = 'draft';
  return v_count;
end;
$$;

-- The organizer confirms who enters a knockout, in entry order, together with its first matches.
create function public.save_entrants(p_stage_id uuid, p_teams uuid[], p_matches jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_tournament_id uuid;
begin
  select tournament_id into v_tournament_id from public.stages where id = p_stage_id;
  if not found or not public.owns_tournament(v_tournament_id) then
    raise exception 'Only the organizer can confirm the teams' using errcode = '42501';
  end if;
  perform 1 from public.tournaments where id = v_tournament_id for update;
  if exists (select 1 from public.matches where stage_id = p_stage_id) then
    raise exception 'This stage has matches: remove them before changing its teams'
      using errcode = '22023';
  end if;
  if coalesce(cardinality(p_teams), 0) not between 2 and 16 then
    raise exception 'A knockout takes 2 to 16 teams' using errcode = '22023';
  end if;
  if (select count(distinct t) from unnest(p_teams) t) <> cardinality(p_teams) then
    raise exception 'A team can enter only once' using errcode = '22023';
  end if;

  delete from public.stage_entrants where stage_id = p_stage_id;
  insert into public.stage_entrants (tournament_id, stage_id, entrant, team_id)
  select v_tournament_id, p_stage_id, t.n, t.team_id
    from unnest(p_teams) with ordinality as t (team_id, n);
  perform public.add_knockout_matches(p_stage_id, p_matches);
end;
$$;

revoke execute on function public.stage_conditions from public, anon;
revoke execute on function public.add_knockout_matches from public, anon;
revoke execute on function public.save_entrants from public, anon;
grant execute on function public.stage_conditions to authenticated;
grant execute on function public.add_knockout_matches to authenticated;
grant execute on function public.save_entrants to authenticated;

-- As in 20261214000000_groups.sql, with the stage's super-over rule (stage_conditions).
create or replace function public.start_fixture(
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

  v_conditions := public.stage_conditions(v_match.stage_id);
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
