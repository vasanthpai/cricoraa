-- Groups and custom structure (ADR 0017): a tournament is an ordered list of stages the
-- organizer builds. A team is in one group per stage, and a stage can have its own format.
-- Who goes through, and the knockout matches, come in a later migration.

-- ─── Stages ──────────────────────────────────────────────────────────────────
alter table public.stages drop constraint stages_kind_check;
alter table public.stages add constraint stages_kind_check check (kind in ('league', 'knockout'));
alter table public.stages
  -- Who goes through, bracket or playoffs, … (packages/schema/src/tournament-structure.ts).
  add column settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  -- This stage's own Playing Conditions; null = the tournament's.
  add column playing_conditions jsonb
    check (playing_conditions is null or playing_conditions ->> 'playersPerSide' is not null),
  add constraint stages_id_tournament_key unique (id, tournament_id);
alter table public.groups add constraint groups_id_stage_key unique (id, stage_id);

-- ─── Teams in groups ─────────────────────────────────────────────────────────
-- Replaces tournament_teams.group_id, which allowed one group for the whole tournament. That
-- column stays until a later release but is no longer written. The foreign keys make sure the
-- team, the stage and the group all belong to the same tournament.
create table public.group_teams (
  tournament_id uuid not null,
  stage_id uuid not null,
  group_id uuid not null,
  team_id uuid not null,
  primary key (stage_id, team_id),
  foreign key (stage_id, tournament_id)
    references public.stages (id, tournament_id) on delete cascade,
  foreign key (group_id, stage_id) references public.groups (id, stage_id) on delete cascade,
  foreign key (tournament_id, team_id)
    references public.tournament_teams (tournament_id, team_id) on delete cascade
);
create index group_teams_group_idx on public.group_teams (group_id);
create index group_teams_team_idx on public.group_teams (tournament_id, team_id);

insert into public.group_teams (tournament_id, stage_id, group_id, team_id)
select tt.tournament_id, s.id, g.id, tt.team_id
  from public.tournament_teams tt
  join public.groups g on g.id = tt.group_id
  join public.stages s on s.id = g.stage_id and s.tournament_id = tt.tournament_id;

alter table public.group_teams enable row level security;
create policy "group_teams: read" on public.group_teams
  for select using (public.can_read_tournament(tournament_id));
create policy "group_teams: owner adds" on public.group_teams
  for insert with check (public.owns_tournament(tournament_id));
-- A team with matches in a group stays in it, or the table would lose those results.
create policy "group_teams: owner removes a team without matches" on public.group_teams
  for delete using (
    public.owns_tournament(tournament_id)
    and not exists (
      select 1 from public.matches m
      where m.group_id = group_teams.group_id
        and group_teams.team_id in (m.home_team_id, m.away_team_id)
    )
  );

-- ─── Functions ───────────────────────────────────────────────────────────────
-- Saves the whole structure: stages in order, with their groups. The app validates it with
-- TournamentStructureSchema first. A stage or group with an `id` is kept and changed, one
-- without is new, and any left out is removed, unless matches were made for it.
-- [{"id"?: uuid, "kind": "league" | "knockout", "name": text, "rounds": 1 | 2,
--   "settings": {…}, "playingConditions": {…} | null, "groups": [{"id"?: uuid, "name": text}]}]
create function public.save_structure(p_tournament_id uuid, p_stages jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_stage jsonb;
  v_group jsonb;
  v_name text;
  v_stage_id uuid;
  v_stage_ids uuid[] := '{}';
  v_group_id uuid;
  v_group_ids uuid[];
  v_position int := 0;
  v_group_position int;
  v_conditions jsonb;
begin
  if not public.owns_tournament(p_tournament_id) then
    raise exception 'Only the organizer can change the structure' using errcode = '42501';
  end if;
  if jsonb_typeof(p_stages) is distinct from 'array' or jsonb_array_length(p_stages) = 0 then
    raise exception 'A tournament needs at least one stage' using errcode = '22023';
  end if;
  -- One change at a time.
  perform 1 from public.tournaments where id = p_tournament_id for update;

  for v_stage in select value from jsonb_array_elements(p_stages) loop
    v_stage_id := (v_stage ->> 'id')::uuid;
    v_conditions := nullif(v_stage -> 'playingConditions', 'null'::jsonb);
    if v_stage_id is null then
      insert into public.stages
        (tournament_id, kind, name, sort_order, rounds, settings, playing_conditions)
      values
        (p_tournament_id, v_stage ->> 'kind', btrim(v_stage ->> 'name'), v_position,
         coalesce((v_stage ->> 'rounds')::int, 1), coalesce(v_stage -> 'settings', '{}'),
         v_conditions)
      returning id into v_stage_id;
    else
      if exists (select 1 from public.matches where stage_id = v_stage_id)
         and not exists (
           select 1 from public.stages where id = v_stage_id and kind = v_stage ->> 'kind'
         )
      then
        raise exception 'A stage with matches can''t change between league and knockout'
          using errcode = '22023';
      end if;
      update public.stages
         set kind = v_stage ->> 'kind',
             name = btrim(v_stage ->> 'name'),
             sort_order = v_position,
             rounds = coalesce((v_stage ->> 'rounds')::int, 1),
             settings = coalesce(v_stage -> 'settings', '{}'),
             playing_conditions = v_conditions
       where id = v_stage_id and tournament_id = p_tournament_id;
      if not found then
        raise exception 'That stage is not in this tournament' using errcode = '22023';
      end if;
    end if;
    v_stage_ids := v_stage_ids || v_stage_id;

    v_group_ids := '{}';
    v_group_position := 0;
    if v_stage ->> 'kind' = 'league' then
      if jsonb_typeof(v_stage -> 'groups') is distinct from 'array'
         or jsonb_array_length(v_stage -> 'groups') = 0
      then
        raise exception 'A league stage needs at least one group' using errcode = '22023';
      end if;
      for v_group in select value from jsonb_array_elements(v_stage -> 'groups') loop
        v_group_id := (v_group ->> 'id')::uuid;
        if v_group_id is null then
          insert into public.groups (stage_id, name, sort_order)
          values (v_stage_id, btrim(v_group ->> 'name'), v_group_position)
          returning id into v_group_id;
        else
          update public.groups
             set name = btrim(v_group ->> 'name'), sort_order = v_group_position
           where id = v_group_id and stage_id = v_stage_id;
          if not found then
            raise exception 'That group is not in this stage' using errcode = '22023';
          end if;
        end if;
        v_group_ids := v_group_ids || v_group_id;
        v_group_position := v_group_position + 1;
      end loop;
    end if;

    select g.name into v_name from public.groups g
     where g.stage_id = v_stage_id and g.id <> all (v_group_ids)
       and exists (select 1 from public.matches m where m.group_id = g.id)
     limit 1;
    if found then
      raise exception '% has matches: remove them before removing the group', v_name
        using errcode = '22023';
    end if;
    delete from public.groups where stage_id = v_stage_id and id <> all (v_group_ids);

    -- The first stage with a single group holds every team, so nobody has to be placed.
    if v_position = 0 and cardinality(v_group_ids) = 1 then
      insert into public.group_teams (tournament_id, stage_id, group_id, team_id)
      select tournament_id, v_stage_id, v_group_ids[1], team_id
        from public.tournament_teams where tournament_id = p_tournament_id
      on conflict (stage_id, team_id) do nothing;
    end if;
    v_position := v_position + 1;
  end loop;

  select s.name into v_name from public.stages s
   where s.tournament_id = p_tournament_id and s.id <> all (v_stage_ids)
     and exists (select 1 from public.matches m where m.stage_id = s.id)
   limit 1;
  if found then
    raise exception '% has matches: remove them before removing the stage', v_name
      using errcode = '22023';
  end if;
  delete from public.stages where tournament_id = p_tournament_id and id <> all (v_stage_ids);
end;
$$;

-- Puts teams in a stage's groups, replacing who was in them: [{"id": uuid, "teams": [uuid]}].
-- Once the stage has matches its groups are fixed; a late team is added to one directly.
create function public.save_groups(p_stage_id uuid, p_groups jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_tournament_id uuid;
begin
  select tournament_id into v_tournament_id from public.stages where id = p_stage_id;
  if not found or not public.owns_tournament(v_tournament_id) then
    raise exception 'Only the organizer can change the groups' using errcode = '42501';
  end if;
  -- Waits for fixtures being made at the same time (add_fixtures takes the same lock).
  perform 1 from public.tournaments where id = v_tournament_id for update;
  if exists (select 1 from public.matches where stage_id = p_stage_id) then
    raise exception 'This stage has matches: remove them before changing the groups'
      using errcode = '22023';
  end if;
  if jsonb_typeof(p_groups) is distinct from 'array' then
    raise exception 'Groups must be a list' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) g
    where not exists (
      select 1 from public.groups where id = (g.value ->> 'id')::uuid and stage_id = p_stage_id
    )
  ) then
    raise exception 'That group is not in this stage' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) g,
      lateral jsonb_array_elements_text(g.value -> 'teams') t
    group by t.value having count(*) > 1
  ) then
    raise exception 'A team can be in only one group' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) g,
      lateral jsonb_array_elements_text(g.value -> 'teams') t
    where not exists (
      select 1 from public.tournament_teams
      where tournament_id = v_tournament_id and team_id = t.value::uuid
    )
  ) then
    raise exception 'Every team must be in the tournament' using errcode = '22023';
  end if;

  delete from public.group_teams where stage_id = p_stage_id;
  insert into public.group_teams (tournament_id, stage_id, group_id, team_id)
  select v_tournament_id, p_stage_id, (g.value ->> 'id')::uuid, t.value::uuid
    from jsonb_array_elements(p_groups) g,
      lateral jsonb_array_elements_text(g.value -> 'teams') t;
end;
$$;

-- create_tournament also takes the structure. Dropped first because a new parameter would
-- otherwise make a second function; callers that don't send it still get one league.
drop function public.create_tournament(text, text, jsonb, jsonb, text, int, date, date, text);
create function public.create_tournament(
  p_name text,
  p_slug text,
  p_playing_conditions jsonb,
  p_rules jsonb,
  p_visibility text default 'public',
  p_rounds int default 1,
  p_starts_on date default null,
  p_ends_on date default null,
  p_ground text default null,
  p_stages jsonb default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_tournament_id uuid := gen_random_uuid();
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
  perform public.save_structure(
    v_tournament_id,
    coalesce(
      nullif(p_stages, 'null'::jsonb),
      jsonb_build_array(jsonb_build_object(
        'kind', 'league', 'name', 'League', 'rounds', p_rounds,
        'groups', '[{"name": "League"}]'::jsonb))
    )
  );
  return v_tournament_id;
end;
$$;

-- Fixtures go in the group both teams are in, with the stage's own format if it has one.
create or replace function public.add_fixtures(p_stage_id uuid, p_fixtures jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_stage public.stages%rowtype;
  v_tournament public.tournaments%rowtype;
  v_only_group uuid;
  v_group_id uuid;
  v_home uuid;
  v_away uuid;
  v_fixture jsonb;
  v_count int := 0;
begin
  select * into v_stage from public.stages where id = p_stage_id;
  if not found or not public.owns_tournament(v_stage.tournament_id) then
    raise exception 'Only the organizer can add fixtures' using errcode = '42501';
  end if;
  select * into v_tournament from public.tournaments where id = v_stage.tournament_id for update;
  if v_stage.kind <> 'league' then
    raise exception 'Only a league stage gets its matches this way' using errcode = '22023';
  end if;
  if jsonb_typeof(p_fixtures) is distinct from 'array' then
    raise exception 'Fixtures must be a list' using errcode = '22023';
  end if;
  -- A first stage with one group is everyone, even a team nobody placed in it.
  if v_stage.sort_order = 0
     and (select count(*) from public.groups where stage_id = p_stage_id) = 1
  then
    select id into v_only_group from public.groups where stage_id = p_stage_id;
  end if;

  for v_fixture in select value from jsonb_array_elements(p_fixtures) loop
    v_home := (v_fixture ->> 'home')::uuid;
    v_away := (v_fixture ->> 'away')::uuid;
    if v_home = v_away then
      raise exception 'A team can''t play itself' using errcode = '22023';
    end if;
    if (
      select count(*) from public.tournament_teams
      where tournament_id = v_tournament.id and team_id in (v_home, v_away)
    ) <> 2 then
      raise exception 'Both teams must be in the tournament' using errcode = '22023';
    end if;
    select h.group_id into v_group_id
      from public.group_teams h
      join public.group_teams a on a.group_id = h.group_id and a.team_id = v_away
     where h.stage_id = p_stage_id and h.team_id = v_home;
    v_group_id := coalesce(v_group_id, v_only_group);
    if v_group_id is null then
      raise exception 'Both teams must be in the same group' using errcode = '22023';
    end if;
    insert into public.matches
      (home_team_id, away_team_id, playing_conditions, visibility, ground, scheduled_at,
       tournament_id, stage_id, group_id, round, match_number)
    values
      (v_home, v_away,
       coalesce(v_stage.playing_conditions, v_tournament.playing_conditions),
       v_tournament.visibility,
       coalesce(nullif(btrim(v_fixture ->> 'ground'), ''), v_tournament.ground),
       (v_fixture ->> 'scheduledAt')::timestamptz,
       v_tournament.id, p_stage_id, v_group_id,
       (v_fixture ->> 'round')::int, (v_fixture ->> 'matchNumber')::int);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.save_structure from public, anon;
revoke execute on function public.save_groups from public, anon;
revoke execute on function public.create_tournament from public, anon;
grant execute on function public.save_structure to authenticated;
grant execute on function public.save_groups to authenticated;
grant execute on function public.create_tournament to authenticated;

-- As in 20261211000000_tournaments.sql, but the stage's own Playing Conditions come first.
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

  select coalesce(s.playing_conditions, t.playing_conditions) into v_conditions
    from public.tournaments t
    left join public.stages s on s.id = v_match.stage_id
   where t.id = v_match.tournament_id;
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
