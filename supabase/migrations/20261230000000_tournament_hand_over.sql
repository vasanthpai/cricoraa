-- Handing over a tournament (ADR 0023): the organizer sends one person a link, and whoever accepts
-- runs the tournament from then on. Same kind of link as a team hand-over: one use, two days.
--
-- The matches move with it, because `created_by` decides who can fix, score and remove them.
-- The organizer may include the teams they own in it (typically ones they typed in); without
-- them the new organizer couldn't change those squads.

alter table public.invites
  add column tournament_id uuid references public.tournaments (id) on delete cascade,
  add column include_teams boolean not null default false;
create index invites_tournament_idx on public.invites (tournament_id);
alter table public.invites drop constraint invites_kind_check;
alter table public.invites add constraint invites_kind_check
  check (
    (kind in ('squad', 'team_owner') and team_id is not null)
    or (kind = 'scorer' and match_id is not null)
    or (kind = 'tournament_owner' and tournament_id is not null)
  );

create policy "invites: the organizer reads the hand-over link" on public.invites
  for select using (kind = 'tournament_owner' and public.owns_tournament(tournament_id));

create function public.create_tournament_owner_invite(
  p_tournament_id uuid,
  p_include_teams boolean default false
)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_expires timestamptz := now() + interval '2 days';
begin
  if not public.owns_tournament(p_tournament_id) then
    raise exception 'Only the organizer can hand the tournament over' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where tournament_id = p_tournament_id and kind = 'tournament_owner'
      and revoked_at is null and used_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  insert into public.invites (kind, tournament_id, include_teams, token_hash, expires_at)
    values ('tournament_owner', p_tournament_id, coalesce(p_include_teams, false),
            public.invite_hash(v_token), v_expires);
  return query select v_token, v_expires;
end;
$$;

create function public.revoke_tournament_owner_invite(p_tournament_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.owns_tournament(p_tournament_id) then
    raise exception 'Only the organizer can stop the hand-over' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where tournament_id = p_tournament_id and kind = 'tournament_owner'
      and revoked_at is null and used_at is null;
end;
$$;

-- The teams a hand-over link takes along: those its sender still owns in the tournament.
create function public.invite_teams(p_invite_id uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select tt.team_id
  from public.invites i
  join public.tournament_teams tt on tt.tournament_id = i.tournament_id
  join public.teams t on t.id = tt.team_id and t.owner_id = i.created_by
  where i.id = p_invite_id and i.kind = 'tournament_owner' and i.include_teams;
$$;
revoke execute on function public.invite_teams(uuid) from public, anon, authenticated;

create function public.accept_tournament_owner_invite(p_token text, p_adult boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_invite public.invites;
  v_old uuid;
  v_teams uuid[];
begin
  if v_me is null then
    raise exception 'Sign in to take over the tournament' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'Accounts are for people aged 18 or over' using errcode = '22023';
  end if;
  select * into v_invite from public.invites
    where token_hash = public.invite_hash(p_token) and kind = 'tournament_owner'
    for update;
  if not found then
    raise exception 'This link doesn''t work. Ask the organizer for a new one.'
      using errcode = '22023';
  end if;
  if v_invite.used_at is not null then
    raise exception 'This link has already been used' using errcode = '22023';
  end if;
  select owner_id into v_old from public.tournaments where id = v_invite.tournament_id for update;
  if v_invite.revoked_at is not null or v_invite.expires_at <= now()
     or v_old <> v_invite.created_by
  then
    raise exception 'This link has stopped working. Ask the organizer for a new one.'
      using errcode = '22023';
  end if;
  if v_old = v_me then
    raise exception 'You already run this tournament' using errcode = '22023';
  end if;

  update public.profiles set adult_confirmed_at = now()
    where id = v_me and adult_confirmed_at is null;
  v_teams := array(select public.invite_teams(v_invite.id));
  update public.tournaments set owner_id = v_me where id = v_invite.tournament_id;
  -- If the old organizer is scoring a match right now, they stay its scorer: their phone may
  -- hold balls that haven't been sent. The new organizer can take scoring back.
  update public.matches
     set created_by = v_me,
         assigned_scorer_id = case
           when scorer_id = v_old and scorer_device_id is not null
             and status not in ('completed', 'abandoned') then v_old
           else assigned_scorer_id
         end
   where tournament_id = v_invite.tournament_id;
  update public.invites set used_at = now(), used_by = v_me where id = v_invite.id;

  update public.teams set owner_id = v_me where id = any (v_teams);
  -- As in a team hand-over, the old owner's links stop; the new owner makes their own.
  update public.invites set revoked_at = now()
    where team_id = any (v_teams) and revoked_at is null and used_at is null;
  return v_invite.tournament_id;
end;
$$;

revoke execute on function public.create_tournament_owner_invite(uuid, boolean) from public, anon;
revoke execute on function public.revoke_tournament_owner_invite(uuid) from public, anon;
revoke execute on function public.accept_tournament_owner_invite(text, boolean) from public, anon;
grant execute on function public.create_tournament_owner_invite(uuid, boolean) to authenticated;
grant execute on function public.revoke_tournament_owner_invite(uuid) to authenticated;
grant execute on function public.accept_tournament_owner_invite(text, boolean) to authenticated;

-- From 20261221000000_fixture_scorers.sql; a hand-over link shows its tournament.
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
