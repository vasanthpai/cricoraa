-- A captain manages their team (ADR 0019), and the new-match form offers it, but create_match
-- still accepted only owned teams and refused at the very last step. Only the team check changes
-- from 20261208010000_create_match.sql.
create or replace function public.create_match(
  p_home_team_id uuid,
  p_away_team_id uuid,
  p_playing_conditions jsonb,
  p_toss jsonb,
  p_home_xi jsonb,
  p_away_xi jsonb,
  p_visibility text default 'public',
  p_ground text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  -- Chosen here, not read back with RETURNING: RETURNING needs the select policy, which can't
  -- see the new row within the same statement.
  v_match_id uuid := gen_random_uuid();
  v_players_per_side int := (p_playing_conditions ->> 'playersPerSide')::int;
  v_side record;
  v_player uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to create a match' using errcode = '42501';
  end if;
  if p_home_team_id = p_away_team_id then
    raise exception 'Pick two different teams' using errcode = '22023';
  end if;
  if not public.is_team_manager(p_home_team_id) or not public.is_team_manager(p_away_team_id) then
    raise exception 'You can only use teams you own or captain' using errcode = '42501';
  end if;
  if coalesce(p_toss ->> 'winner', '') not in ('home', 'away')
     or coalesce(p_toss ->> 'choice', '') not in ('bat', 'bowl')
  then
    raise exception 'Toss needs a winner (home or away) and a choice (bat or bowl)'
      using errcode = '22023';
  end if;
  if v_players_per_side is null then
    raise exception 'Playing Conditions need playersPerSide' using errcode = '22023';
  end if;

  for v_side in
    select p_home_team_id as team_id, p_home_xi as xi
    union all
    select p_away_team_id, p_away_xi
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
        select 1 from public.team_players
        where team_id = v_side.team_id and player_id = v_player
      ) then
        raise exception 'Every player must be in their team''s squad' using errcode = '22023';
      end if;
    end loop;
  end loop;

  if exists (
    select 1 from jsonb_array_elements_text(p_home_xi -> 'players') h
    join jsonb_array_elements_text(p_away_xi -> 'players') a on a.value = h.value
  ) then
    raise exception 'A player can only play for one team' using errcode = '22023';
  end if;

  insert into public.matches
    (id, home_team_id, away_team_id, playing_conditions, toss, visibility, ground)
  values
    (v_match_id, p_home_team_id, p_away_team_id, p_playing_conditions, p_toss, p_visibility,
     nullif(btrim(p_ground), ''));

  insert into public.match_players (match_id, team_id, player_id, is_captain, is_keeper)
  select v_match_id, s.team_id, p.value::uuid,
         p.value = s.xi ->> 'captain',
         p.value = coalesce(s.xi ->> 'keeper', '')
  from (
    select p_home_team_id as team_id, p_home_xi as xi
    union all
    select p_away_team_id, p_away_xi
  ) s
  cross join lateral jsonb_array_elements_text(s.xi -> 'players') p;

  return v_match_id;
end;
$$;
