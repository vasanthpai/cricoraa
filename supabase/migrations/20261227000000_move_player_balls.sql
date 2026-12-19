-- Support moves everything scored under a wrong name to the right player, together with the
-- playing XI (ADR 0022).

-- Says so from who made the change, not from who is asking: an edge function writes this one.
create or replace function public.mark_support_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.by_support := not exists (
    select 1 from public.matches
     where id = new.match_id
       and (created_by = new.changed_by or assigned_scorer_id = new.changed_by)
  );
  if new.by_support then perform public.count_support_fix(new.match_id, new.changed_by); end if;
  return new;
end;
$$;

-- The `admin` edge function has replayed the match with the new event and sends the state.
-- `swap_player` covers everyone who hasn't played yet.
create function public.admin_move_player(
  p_match_id uuid,
  p_admin_id uuid,
  p_device_id uuid,
  p_out uuid,
  p_in uuid,
  p_next_seq int,
  p_state jsonb,
  p_result jsonb default null
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_out public.match_players%rowtype;
  v_next int;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found or not public.supports_match(p_match_id, p_admin_id) then
    raise exception 'Nobody asked for help with this match, or the help has ended'
      using errcode = '42501';
  end if;
  -- The same rule as match_to_fix: another phone may hold balls nobody else knows about.
  if v_match.status <> 'completed' and v_match.scorer_device_id is distinct from p_device_id
     and v_match.scorer_device_id is not null
  then
    raise exception 'Another phone is scoring this match. Take over scoring first'
      using errcode = '22023';
  end if;

  select * into v_out from public.match_players
   where match_id = p_match_id and player_id = p_out;
  if not found then
    raise exception 'That player isn''t in the playing XI' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.match_players where match_id = p_match_id and player_id = p_in
  ) then
    raise exception 'The new player is already in this match' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.tournament_players
     where tournament_id = v_match.tournament_id and team_id = v_out.team_id and player_id = p_in
    union all
    select 1 from public.team_players
     where v_match.tournament_id is null and team_id = v_out.team_id and player_id = p_in
  ) then
    raise exception 'The new player must be in the same team''s squad' using errcode = '22023';
  end if;

  select coalesce(max(seq) + 1, 0) into v_next from public.match_events where match_id = p_match_id;
  if v_next <> p_next_seq then
    raise exception 'A ball arrived in the meantime' using errcode = 'CR409';
  end if;

  -- The XI first: the new event tells open pages to load it.
  update public.match_players set player_id = p_in
   where match_id = p_match_id and player_id = p_out;
  insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
  values (p_match_id, v_next, gen_random_uuid(), 'replacePlayer',
          jsonb_build_object('type', 'replacePlayer', 'playerId', p_out, 'byId', p_in), p_admin_id);
  -- No runs or wickets change, so neither does the match's status.
  insert into public.match_snapshots (match_id, state, last_seq, result, updated_at)
  values (p_match_id, p_state, v_next, nullif(p_result, 'null'::jsonb), now())
  on conflict (match_id) do update
     set state = excluded.state, last_seq = excluded.last_seq,
         result = excluded.result, updated_at = excluded.updated_at;
  insert into public.match_changes (match_id, kind, before, after, changed_by)
  select p_match_id, 'player',
         jsonb_build_object('id', o.id, 'name', o.name, 'teamId', v_out.team_id),
         jsonb_build_object('id', i.id, 'name', i.name, 'teamId', v_out.team_id, 'withBalls', true),
         p_admin_id
    from public.players o, public.players i where o.id = p_out and i.id = p_in;
end;
$$;
revoke execute on function public.admin_move_player(uuid, uuid, uuid, uuid, uuid, int, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_move_player(uuid, uuid, uuid, uuid, uuid, int, jsonb, jsonb)
  to service_role;
