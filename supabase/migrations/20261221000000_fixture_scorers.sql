-- Fixture scorers (plan: docs/plans/team-roles-and-invites.md, PR 4).
--
-- The organizer can't be at every ground. They send a scorer link for one fixture; whoever
-- accepts is the match's assigned scorer: they see the match and its tournament, start the
-- fixture (toss and XIs) and score it with the usual scorer lock. Nothing else changes for them.
-- `scorer_id` stays what it was: whoever holds the lock now.

alter table public.matches add column assigned_scorer_id uuid references auth.users (id);
create index matches_assigned_scorer_idx on public.matches (assigned_scorer_id);

-- ─── Reading ─────────────────────────────────────────────────────────────────
create or replace function public.can_read_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id
      and (
        m.visibility = 'public' or m.created_by = auth.uid() or m.scorer_id = auth.uid()
        or m.assigned_scorer_id = auth.uid()
      )
  );
$$;

-- The scorer needs the tournament's squads to pick the XIs.
create or replace function public.can_read_tournament(p_tournament_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id
      and (
        t.visibility = 'public' or t.owner_id = auth.uid()
        or exists (
          select 1 from public.tournament_teams tt
          where tt.tournament_id = t.id and public.is_team_manager(tt.team_id)
        )
        or exists (
          select 1 from public.matches m
          where m.tournament_id = t.id and m.assigned_scorer_id = auth.uid()
        )
      )
  );
$$;

-- ─── Scoring ─────────────────────────────────────────────────────────────────
create or replace function public.take_scorer_lock(
  p_match_id uuid,
  p_device_id uuid,
  p_force boolean default false
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_until timestamptz := now() + interval '10 minutes';
begin
  if auth.uid() is null then
    raise exception 'Sign in to score this match' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_match.created_by <> auth.uid() and v_match.assigned_scorer_id is distinct from auth.uid() then
    raise exception 'Only the person who created this match, or its scorer, can score it'
      using errcode = '42501';
  end if;
  if v_match.scorer_device_id is not null
     and v_match.scorer_device_id <> p_device_id
     and not p_force then
    return jsonb_build_object(
      'granted', false,
      'lastSeenAt', v_match.scorer_lock_expires_at - interval '10 minutes'
    );
  end if;
  update public.matches
     set scorer_id = auth.uid(), scorer_device_id = p_device_id, scorer_lock_expires_at = v_until
   where id = p_match_id;
  return jsonb_build_object('granted', true, 'expiresAt', v_until);
end;
$$;

create or replace function public.release_scorer_lock(p_match_id uuid, p_device_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set scorer_device_id = null, scorer_lock_expires_at = null
   where id = p_match_id and scorer_device_id = p_device_id
     and (created_by = auth.uid() or assigned_scorer_id = auth.uid());
  return found;
end;
$$;

-- Toss and XIs: the organizer, or the match's scorer.
create or replace function public.start_fixture(
  p_match_id uuid,
  p_toss jsonb,
  p_home_xi jsonb,
  p_away_xi jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_conditions jsonb;
  v_players_per_side int;
  v_side record;
  v_player uuid;
begin
  -- Runs with its own rights, so the scorer the organizer assigned can start the fixture too;
  -- these checks are the only way in.
  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.tournament_id is null then
    raise exception 'Fixture not found' using errcode = 'P0002';
  end if;
  if not public.owns_tournament(v_match.tournament_id)
     and v_match.assigned_scorer_id is distinct from auth.uid()
  then
    raise exception 'Only the organizer or this match''s scorer can start it' using errcode = '42501';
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
revoke execute on function public.start_fixture(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.start_fixture(uuid, jsonb, jsonb, jsonb) to authenticated;

-- ─── Scorer links ────────────────────────────────────────────────────────────
alter table public.invites
  alter column team_id drop not null,
  add column match_id uuid references public.matches (id) on delete cascade;
create index invites_match_idx on public.invites (match_id);
alter table public.invites drop constraint invites_kind_check;
alter table public.invites add constraint invites_kind_check
  check (
    (kind in ('squad', 'team_owner') and team_id is not null)
    or (kind = 'scorer' and match_id is not null)
  );

create policy "invites: the organizer reads scorer links" on public.invites
  for select using (
    kind = 'scorer' and exists (
      select 1 from public.matches m
      where m.id = match_id and public.owns_tournament(m.tournament_id)
    )
  );

-- One use, until the end of the match (at most 30 days). A new one stops the old.
create function public.create_scorer_invite(p_match_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_token text;
  v_expires timestamptz := now() + interval '30 days';
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.tournament_id is null
     or not public.owns_tournament(v_match.tournament_id)
  then
    raise exception 'Only the organizer can send a scorer link' using errcode = '42501';
  end if;
  if v_match.status in ('completed', 'abandoned') then
    raise exception 'This match is over' using errcode = '22023';
  end if;
  update public.invites set revoked_at = now()
    where match_id = p_match_id and kind = 'scorer' and revoked_at is null and used_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  insert into public.invites (kind, match_id, token_hash, expires_at)
    values ('scorer', p_match_id, public.invite_hash(v_token), v_expires);
  return query select v_token, v_expires;
end;
$$;

-- Stops an unused link, and takes scoring away from the assigned scorer (their phone loses the
-- lock; the organizer scores, or sends a new link).
create function public.remove_scorer(p_match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.matches
    where id = p_match_id and tournament_id is not null and public.owns_tournament(tournament_id)
  ) then
    raise exception 'Only the organizer can change the scorer' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where match_id = p_match_id and kind = 'scorer' and revoked_at is null and used_at is null;
  update public.matches
     set scorer_id = case when scorer_id = assigned_scorer_id then null else scorer_id end,
         scorer_device_id = case when scorer_id = assigned_scorer_id then null else scorer_device_id end,
         scorer_lock_expires_at = case when scorer_id = assigned_scorer_id then null else scorer_lock_expires_at end,
         assigned_scorer_id = null
   where id = p_match_id;
end;
$$;

create function public.accept_scorer_invite(p_token text, p_adult boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_invite public.invites;
begin
  if v_me is null then
    raise exception 'Sign in to score this match' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'Accounts are for people aged 18 or over' using errcode = '22023';
  end if;
  select * into v_invite from public.invites
    where token_hash = public.invite_hash(p_token) and kind = 'scorer'
    for update;
  if not found then
    raise exception 'This link doesn''t work. Ask the organizer for a new one.'
      using errcode = '22023';
  end if;
  if v_invite.used_at is not null then
    raise exception 'This link has already been used' using errcode = '22023';
  end if;
  if v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'This link has stopped working. Ask the organizer for a new one.'
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.matches
    where id = v_invite.match_id and status in ('completed', 'abandoned')
  ) then
    raise exception 'This match is over' using errcode = '22023';
  end if;
  update public.profiles set adult_confirmed_at = now()
    where id = v_me and adult_confirmed_at is null;
  update public.matches set assigned_scorer_id = v_me where id = v_invite.match_id;
  update public.invites set used_at = now(), used_by = v_me where id = v_invite.id;
  return v_invite.match_id;
end;
$$;

revoke execute on function public.create_scorer_invite(uuid) from public, anon;
revoke execute on function public.remove_scorer(uuid) from public, anon;
revoke execute on function public.accept_scorer_invite(text, boolean) from public, anon;
grant execute on function public.create_scorer_invite(uuid) to authenticated;
grant execute on function public.remove_scorer(uuid) to authenticated;
grant execute on function public.accept_scorer_invite(text, boolean) to authenticated;

-- The join page shows a scorer link's match instead of a team.
create or replace function public.invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_invite public.invites;
  v_team public.teams;
  v_status text;
  v_me uuid := auth.uid();
  v_match jsonb;
begin
  select * into v_invite from public.invites where token_hash = public.invite_hash(p_token);
  if not found then
    return jsonb_build_object('status', 'unknown');
  end if;
  if v_invite.kind = 'scorer' then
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
    'team', case when v_invite.kind = 'scorer' then null else jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'shortName', v_team.short_name,
      'logoPath', v_team.logo_path, 'colour', v_team.colour
    ) end,
    'expiresAt', v_invite.expires_at,
    'signedIn', v_me is not null,
    'isOwner', v_me is not null and v_team.owner_id = v_me,
    'alreadyIn', v_me is not null and exists (
      select 1 from public.team_players tp join public.players p on p.id = tp.player_id
      where tp.team_id = v_team.id and p.profile_id = v_me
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
