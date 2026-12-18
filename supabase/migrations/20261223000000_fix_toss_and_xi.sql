-- Fix a wrong toss or playing XI after the match was created (admin panel plan, PR 2). These
-- live on the match, not in the event log, so every change is kept in match_changes.

-- ─── What was changed ────────────────────────────────────────────────────────
create table public.match_changes (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  kind text not null check (kind in ('toss', 'player')),
  -- Toss: {winner, choice}. Player: {id, name, teamId}; the name stays if the record is renamed.
  before jsonb not null,
  after jsonb not null,
  changed_by uuid references auth.users (id) on delete set null default auth.uid(),
  changed_at timestamptz not null default now()
);
create index match_changes_match_idx on public.match_changes (match_id);
alter table public.match_changes enable row level security;
-- Everyone who can see the match sees what changed, but not which account did it. Written only
-- by the functions below.
create policy "match_changes: read" on public.match_changes
  for select using (public.can_read_match(match_id));
revoke all on public.match_changes from public, anon, authenticated;
grant select (id, match_id, kind, before, after, changed_at) on public.match_changes
  to anon, authenticated;

-- ─── No way around the record ────────────────────────────────────────────────
-- The creator could change any column of a match through the API. The app only ever moves a
-- fixture's date and ground; everything else goes through functions with their own rights.
revoke update on public.matches from anon, authenticated;
grant update (scheduled_at, ground) on public.matches to authenticated;
revoke update, delete on public.match_players from anon, authenticated;

-- ─── Who may fix a match, and from where ─────────────────────────────────────
-- Locks the match row, so a ball can't arrive halfway through a change. While a match is being
-- scored, only the scoring phone may change it: another phone can't know about balls that phone
-- hasn't sent yet (ADR 0012).
create function public.match_to_fix(p_match_id uuid, p_device_id uuid) returns public.matches
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found or auth.uid() is null or (
    v_match.created_by <> auth.uid() and v_match.assigned_scorer_id is distinct from auth.uid()
  ) then
    raise exception 'Only the organizer or this match''s scorer can change it'
      using errcode = '42501';
  end if;
  if v_match.toss is null then
    raise exception 'This match hasn''t had its toss yet' using errcode = '22023';
  end if;
  if v_match.status <> 'completed' and v_match.scorer_device_id is distinct from p_device_id
     and v_match.scorer_device_id is not null
  then
    raise exception 'Another phone is scoring this match. Change it there, or take over scoring first'
      using errcode = '22023';
  end if;
  return v_match;
end;
$$;
revoke execute on function public.match_to_fix(uuid, uuid) from public, anon, authenticated;

-- ─── Toss ────────────────────────────────────────────────────────────────────
create function public.change_toss(p_match_id uuid, p_device_id uuid, p_toss jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype := public.match_to_fix(p_match_id, p_device_id);
  v_toss jsonb;
  v_first text;
  v_batted text;
begin
  if coalesce(p_toss ->> 'winner', '') not in ('home', 'away')
     or coalesce(p_toss ->> 'choice', '') not in ('bat', 'bowl')
  then
    raise exception 'Toss needs a winner (home or away) and a choice (bat or bowl)'
      using errcode = '22023';
  end if;
  v_toss := jsonb_build_object('winner', p_toss ->> 'winner', 'choice', p_toss ->> 'choice');
  if v_toss = v_match.toss then return; end if;

  v_first := case
    when v_toss ->> 'choice' = 'bat' then v_toss ->> 'winner'
    when v_toss ->> 'winner' = 'home' then 'away'
    else 'home'
  end;
  select state -> 'innings' -> 0 ->> 'battingSide' into v_batted
    from public.match_snapshots where match_id = p_match_id;
  if v_batted is not null and v_batted <> v_first then
    raise exception 'The other team has already batted first. Undo back to the start, then change the toss'
      using errcode = '22023';
  end if;

  update public.matches set toss = v_toss where id = p_match_id;
  insert into public.match_changes (match_id, kind, before, after)
  values (p_match_id, 'toss', v_match.toss, v_toss);
end;
$$;
revoke execute on function public.change_toss(uuid, uuid, jsonb) from public, anon;
grant execute on function public.change_toss(uuid, uuid, jsonb) to authenticated;

-- ─── Playing XI ──────────────────────────────────────────────────────────────
-- Swaps a player who hasn't batted, bowled or fielded yet for another from the squad, who also
-- takes over being captain or keeper.
create function public.swap_player(p_match_id uuid, p_device_id uuid, p_out uuid, p_in uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype := public.match_to_fix(p_match_id, p_device_id);
  v_out public.match_players%rowtype;
begin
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

  -- The replayed state names everyone who took part. A player picked by mistake and undone isn't
  -- in it, so they can be swapped. But undoing a correction brings the replaced balls back, so in
  -- a corrected match anyone the log has ever named stays.
  if exists (
    select 1 from public.match_snapshots
     where match_id = p_match_id and position(p_out::text in state::text) > 0
  ) or (
    exists (
      select 1 from public.match_events where match_id = p_match_id and type = 'correction'
    ) and exists (
      select 1 from public.match_events
       where match_id = p_match_id and position(p_out::text in payload::text) > 0
    )
  ) then
    raise exception 'That player has already taken part in this match' using errcode = '22023';
  end if;

  update public.match_players set player_id = p_in
   where match_id = p_match_id and player_id = p_out;
  insert into public.match_changes (match_id, kind, before, after)
  select p_match_id, 'player',
         jsonb_build_object('id', o.id, 'name', o.name, 'teamId', v_out.team_id),
         jsonb_build_object('id', i.id, 'name', i.name, 'teamId', v_out.team_id)
    from public.players o, public.players i where o.id = p_out and i.id = p_in;
end;
$$;
revoke execute on function public.swap_player(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.swap_player(uuid, uuid, uuid, uuid) to authenticated;
