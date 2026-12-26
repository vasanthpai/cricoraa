-- Past players (plans/lists-squads-and-speed.md, PR 5). A player who leaves a team stays on its
-- page as a past player instead of being deleted, and can be brought back. Their matches and
-- stats never depended on the squad row; now the team remembers them too.
--
-- Past players aren't picked: not as captain, not into a tournament squad, not by the app for
-- an XI. They stay in tournament squads they were already in, and in matches already made, so
-- nothing played changes. Added only: old apps that still delete a squad row keep working.

alter table public.team_players add column left_at timestamptz;
-- The captain manages the team (is_team_manager), so a past player can't be captain.
alter table public.team_players
  add constraint team_players_captain_is_current check (left_at is null or not is_captain);

-- ─── Moving a player to past players, and back ──────────────────────────────
-- The team's managers move anyone; a player moves themselves ("Leave team"). Only managers
-- bring someone back: a player who wants back in uses the team's invite link.
create function public.set_past_player(p_team_id uuid, p_player_id uuid, p_past boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_manager boolean := public.is_team_manager(p_team_id);
begin
  if not exists (
    select 1 from public.team_players where team_id = p_team_id and player_id = p_player_id
  ) then
    raise exception 'This player isn''t in the squad' using errcode = '22023';
  end if;
  if not v_manager and (
    not p_past
    or not exists (select 1 from public.players where id = p_player_id and profile_id = v_me)
  ) then
    raise exception 'Only the team''s owner or captain can change its squad' using errcode = '42501';
  end if;
  if p_past then
    update public.team_players set left_at = now(), is_captain = false
      where team_id = p_team_id and player_id = p_player_id and left_at is null;
  else
    update public.team_players set left_at = null
      where team_id = p_team_id and player_id = p_player_id;
  end if;
end;
$$;
revoke execute on function public.set_past_player(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_past_player(uuid, uuid, boolean) to authenticated;

-- ─── Only current players are picked ────────────────────────────────────────
create or replace function public.set_captain(p_team_id uuid, p_player_id uuid default null) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can choose the captain' using errcode = '42501';
  end if;
  update public.team_players set is_captain = false where team_id = p_team_id and is_captain;
  if p_player_id is not null then
    update public.team_players set is_captain = true
      where team_id = p_team_id and player_id = p_player_id and left_at is null;
    if not found then
      raise exception 'The captain must be in the squad' using errcode = '22023';
    end if;
  end if;
end;
$$;


create or replace function public.check_tournament_player() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rules jsonb;
  v_name text;
  v_profile uuid;
  v_other text;
begin
  select rules into v_rules from public.tournaments where id = new.tournament_id for update;
  if not exists (
    select 1 from public.team_players
     where team_id = new.team_id and player_id = new.player_id and left_at is null
  ) then
    raise exception 'Add the player to the team''s squad first' using errcode = '22023';
  end if;
  if coalesce(v_rules ->> 'oneTeamPerPlayer', 'true') <> 'false' then
    select name, profile_id into v_name, v_profile from public.players where id = new.player_id;
    select t.name into v_other
      from public.tournament_players tp
      join public.players p on p.id = tp.player_id
      join public.teams t on t.id = tp.team_id
      where tp.tournament_id = new.tournament_id and tp.team_id <> new.team_id
        and (tp.player_id = new.player_id or (v_profile is not null and p.profile_id = v_profile))
      limit 1;
    if v_other is not null then
      raise exception '% already plays for % in this tournament', v_name, v_other
        using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;


-- ─── Invites: a past player who joins again comes back ──────────────────────
create or replace function public.accept_squad_invite(
  p_token text,
  p_adult boolean,
  p_player_id uuid default null,
  p_name text default null,
  p_role text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_invite public.invites;
  v_player uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_clash text;
begin
  if v_me is null then
    raise exception 'Sign in to join a team' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'Accounts are for players aged 18 or over. Ask the team to add you by name.'
      using errcode = '22023';
  end if;
  select * into v_invite from public.invites
    where token_hash = public.invite_hash(p_token) and kind = 'squad';
  if not found then
    raise exception 'This invite link doesn''t work. Ask the team for a new one.'
      using errcode = '22023';
  end if;
  if v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'This invite link has stopped working. Ask the team for a new one.'
      using errcode = '22023';
  end if;
  perform 1 from public.teams where id = v_invite.team_id for update;

  update public.profiles set adult_confirmed_at = now()
    where id = v_me and adult_confirmed_at is null;

  -- Current players first: a past player who joins again comes back.
  select p.id into v_player from public.team_players tp join public.players p on p.id = tp.player_id
    where tp.team_id = v_invite.team_id and p.profile_id = v_me
    order by tp.left_at nulls first
    limit 1;
  if v_player is not null then
    if p_player_id is not null and p_player_id <> v_player then
      raise exception 'You''re already in this squad' using errcode = '22023';
    end if;
    update public.team_players set left_at = null
      where team_id = v_invite.team_id and player_id = v_player and left_at is not null;
    return v_player;
  end if;

  if p_player_id is not null then
    -- One person, one team per tournament: claiming this record mustn't put them in two.
    v_clash := public.account_clash(p_player_id, v_me);
    if v_clash is not null then
      raise exception 'You already play for %, so you can''t also be this player. Ask the organizer to take one of them out of the tournament first.', v_clash
        using errcode = '22023';
    end if;
    update public.players p set profile_id = v_me
      where p.id = p_player_id and p.profile_id is null
        and exists (
          select 1 from public.team_players tp
          where tp.team_id = v_invite.team_id and tp.player_id = p.id
        );
    if not found then
      raise exception 'Someone has already claimed this player, or they left the squad'
        using errcode = '22023';
    end if;
    -- Claiming a past player's record brings them back.
    update public.team_players set left_at = null
      where team_id = v_invite.team_id and player_id = p_player_id and left_at is not null;
    return p_player_id;
  end if;

  select id into v_player from public.players
    where profile_id = v_me order by created_at desc limit 1;
  if v_player is null then
    if char_length(v_name) not between 1 and 80 then
      raise exception 'Enter your name (80 characters at most)' using errcode = '22023';
    end if;
    if p_role is not null and p_role not in ('batter', 'bowler', 'allRounder', 'keeper') then
      raise exception 'Unknown role' using errcode = '22023';
    end if;
    insert into public.players (name, role, owner_id, profile_id)
      values (v_name, p_role, v_me, v_me)
      returning id into v_player;
  end if;
  insert into public.team_players (team_id, player_id) values (v_invite.team_id, v_player)
    on conflict (team_id, player_id) do update set left_at = null;
  return v_player;
end;
$$;


create or replace function public.invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_invite public.invites;
  v_team public.teams;
  v_status text;
  v_me uuid := auth.uid();
  v_match jsonb;
  v_tournament jsonb;
begin
  select * into v_invite from public.invites where token_hash = public.invite_hash(p_token);
  if not found then
    return jsonb_build_object('status', 'unknown');
  end if;
  if v_invite.kind = 'tournament_owner' then
    select jsonb_build_object(
      'id', t.id, 'name', t.name, 'logoPath', t.logo_path,
      'isOwner', v_me is not null and t.owner_id = v_me,
      'teams', case
        when v_invite.used_at is null and v_invite.revoked_at is null and v_invite.expires_at > now()
        then coalesce((
          select jsonb_agg(tm.name order by tm.name) from public.teams tm
          where tm.id in (select public.invite_teams(v_invite.id))
        ), '[]'::jsonb)
        else '[]'::jsonb
      end
    ) into v_tournament
    from public.tournaments t where t.id = v_invite.tournament_id;
  elsif v_invite.kind = 'scorer' then
    select jsonb_build_object(
      'id', m.id, 'tournamentId', m.tournament_id, 'tournament', t.name,
      'home', h.name, 'away', a.name, 'started', m.toss is not null,
      'isScorer', v_me is not null and m.assigned_scorer_id = v_me
    ) into v_match
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
    join public.teams h on h.id = m.home_team_id
    join public.teams a on a.id = m.away_team_id
    where m.id = v_invite.match_id;
  else
    select * into v_team from public.teams where id = v_invite.team_id;
  end if;
  v_status := case
    when v_invite.used_at is not null then 'used'
    when v_invite.revoked_at is not null then 'revoked'
    when v_invite.expires_at <= now() then 'expired'
    else 'open'
  end;
  return jsonb_build_object(
    'status', v_status,
    'kind', v_invite.kind,
    'match', v_match,
    'tournament', v_tournament,
    'team', case when v_invite.team_id is null then null else jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'shortName', v_team.short_name,
      'logoPath', v_team.logo_path, 'colour', v_team.colour
    ) end,
    'expiresAt', v_invite.expires_at,
    'signedIn', v_me is not null,
    'isOwner', v_me is not null and coalesce(v_team.owner_id = v_me, false),
    -- A past player is invited to come back, so they aren't "already in".
    'alreadyIn', v_me is not null and exists (
      select 1 from public.team_players tp join public.players p on p.id = tp.player_id
      where tp.team_id = v_team.id and p.profile_id = v_me and tp.left_at is null
    ),
    'myPlayer', (
      select jsonb_build_object('id', p.id, 'name', p.name) from public.players p
      where v_me is not null and p.profile_id = v_me
      order by p.created_at desc limit 1
    ),
    'unclaimed', case
      when v_me is null or v_status <> 'open' or v_invite.kind <> 'squad' then '[]'::jsonb
      else coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'nickname', p.nickname)
          order by tp.added_at, p.name)
        from public.team_players tp join public.players p on p.id = tp.player_id
        where tp.team_id = v_team.id and p.profile_id is null
      ), '[]'::jsonb)
    end
  );
end;
$$;
