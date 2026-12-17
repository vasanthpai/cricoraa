-- Team roles (#71, plan: docs/plans/team-roles-and-invites.md, ADR 0019).
--
-- A team has one owner and is managed by its owner and its captain: the account linked to the
-- squad player marked captain. Managers edit the team, its squad, its contact, its logo, its
-- invite link and its tournament squads. Only the owner chooses the captain and hands the team
-- over. Squad rows stay owner-only to update, because the only thing to update is the captaincy.

-- ─── Who manages a team ──────────────────────────────────────────────────────
create function public.is_team_manager(p_team_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid())
    or exists (
      select 1 from public.team_players tp join public.players p on p.id = tp.player_id
      where tp.team_id = p_team_id and tp.is_captain and p.profile_id = auth.uid()
    );
$$;

-- ─── Teams ───────────────────────────────────────────────────────────────────
-- Managers edit the details; `owner_id` changes only by a hand-over.
drop policy "teams: update own" on public.teams;
create policy "teams: managers update" on public.teams
  for update using (public.is_team_manager(id)) with check (public.is_team_manager(id));
revoke update on public.teams from anon, authenticated;
grant update (name, short_name, logo_url, logo_path, colour, home_ground)
  on public.teams to authenticated;

-- ─── Squads ──────────────────────────────────────────────────────────────────
drop policy "team_players: team owner adds" on public.team_players;
drop policy "team_players: team owner removes" on public.team_players;
create policy "team_players: managers add" on public.team_players
  for insert with check (public.is_team_manager(team_id));
create policy "team_players: managers remove" on public.team_players
  for delete using (public.is_team_manager(team_id));

-- ─── Player records ──────────────────────────────────────────────────────────
-- Until a player claims a record, whoever typed it in and the managers of any squad it is in
-- edit it; after that, only the player.
drop policy "players: owner or the player updates" on public.players;
create function public.manages_player(p_player_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_players tp
    where tp.player_id = p_player_id and public.is_team_manager(tp.team_id)
  );
$$;
create policy "players: team or the player updates" on public.players
  for update
  using (
    (profile_id is null and (owner_id = auth.uid() or public.manages_player(id)))
    or profile_id = auth.uid()
  )
  with check (
    (profile_id is null and (owner_id = auth.uid() or public.manages_player(id)))
    or profile_id = auth.uid()
  );

-- ─── Contacts and logos ──────────────────────────────────────────────────────
drop policy "team_contacts: team owner only" on public.team_contacts;
create policy "team_contacts: managers only" on public.team_contacts
  for all to authenticated
  using (public.is_team_manager(team_id))
  with check (public.is_team_manager(team_id));

create or replace function public.owns_image(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^(teams|tournaments)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
    and case split_part(p_name, '/', 1)
      when 'teams' then public.is_team_manager(split_part(p_name, '/', 2)::uuid)
      else exists (
        select 1 from public.tournaments t
        where t.id::text = split_part(p_name, '/', 2) and t.owner_id = auth.uid()
      )
    end;
$$;

-- ─── Tournaments: teams see the tournaments they play in, and edit their squads ──
-- Until the organizer marks squads final; after that only the organizer changes them.
alter table public.tournaments add column squads_final_at timestamptz;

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
      )
  );
$$;

create function public.edits_tournament_squad(p_tournament_id uuid, p_team_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.owns_tournament(p_tournament_id)
    or (
      public.is_team_manager(p_team_id)
      and exists (
        select 1 from public.tournaments
        where id = p_tournament_id and squads_final_at is null
      )
    );
$$;

drop policy "tournament_players: owner adds" on public.tournament_players;
drop policy "tournament_players: owner removes" on public.tournament_players;
create policy "tournament_players: organizer or team adds" on public.tournament_players
  for insert with check (public.edits_tournament_squad(tournament_id, team_id));
create policy "tournament_players: organizer or team removes" on public.tournament_players
  for delete using (public.edits_tournament_squad(tournament_id, team_id));

-- ─── Invites: managers share the squad link; the owner hands the team over ───
alter table public.invites
  add column used_at timestamptz,
  add column used_by uuid references auth.users (id);
create index invites_used_by_idx on public.invites (used_by);
alter table public.invites drop constraint invites_kind_check;
alter table public.invites add constraint invites_kind_check
  check (kind in ('squad', 'team_owner'));

drop policy "invites: team owner reads" on public.invites;
create policy "invites: managers read the squad link, the owner all" on public.invites
  for select using (
    (kind = 'squad' and public.is_team_manager(team_id))
    or exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );

create or replace function public.create_squad_invite(p_team_id uuid, p_days int default 7)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_expires timestamptz;
begin
  if not public.is_team_manager(p_team_id) then
    raise exception 'Only the team''s owner or captain can make an invite link'
      using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'A link lasts between 1 and 30 days' using errcode = '22023';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'squad' and revoked_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  v_expires := now() + make_interval(days => p_days);
  insert into public.invites (kind, team_id, token_hash, expires_at)
    values ('squad', p_team_id, public.invite_hash(v_token), v_expires);
  return query select v_token, v_expires;
end;
$$;

create or replace function public.revoke_squad_invite(p_team_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_manager(p_team_id) then
    raise exception 'Only the team''s owner or captain can stop the link' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'squad' and revoked_at is null;
end;
$$;

-- A hand-over link: one use, two days. A new one stops the old.
create function public.create_owner_invite(p_team_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_expires timestamptz := now() + interval '2 days';
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can hand it over' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'team_owner' and revoked_at is null and used_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  insert into public.invites (kind, team_id, token_hash, expires_at)
    values ('team_owner', p_team_id, public.invite_hash(v_token), v_expires);
  return query select v_token, v_expires;
end;
$$;

create function public.revoke_owner_invite(p_team_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can stop the hand-over' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'team_owner' and revoked_at is null and used_at is null;
end;
$$;

create function public.accept_owner_invite(p_token text, p_adult boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_invite public.invites;
begin
  if v_me is null then
    raise exception 'Sign in to take over the team' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'Accounts are for people aged 18 or over' using errcode = '22023';
  end if;
  select * into v_invite from public.invites
    where token_hash = public.invite_hash(p_token) and kind = 'team_owner'
    for update;
  if not found then
    raise exception 'This link doesn''t work. Ask the owner for a new one.' using errcode = '22023';
  end if;
  if v_invite.used_at is not null then
    raise exception 'This link has already been used' using errcode = '22023';
  end if;
  if v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'This link has stopped working. Ask the owner for a new one.'
      using errcode = '22023';
  end if;
  update public.profiles set adult_confirmed_at = now()
    where id = v_me and adult_confirmed_at is null;
  update public.teams set owner_id = v_me where id = v_invite.team_id;
  update public.invites set used_at = now(), used_by = v_me where id = v_invite.id;
  -- The old owner's squad link stops too; the new owner makes their own.
  update public.invites set revoked_at = now()
    where team_id = v_invite.team_id and revoked_at is null and used_at is null;
  return v_invite.team_id;
end;
$$;

-- The join page tells the two kinds apart, and a used hand-over link says so.
create or replace function public.invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_invite public.invites;
  v_team public.teams;
  v_status text;
  v_me uuid := auth.uid();
begin
  select * into v_invite from public.invites where token_hash = public.invite_hash(p_token);
  if not found then
    return jsonb_build_object('status', 'unknown');
  end if;
  select * into v_team from public.teams where id = v_invite.team_id;
  v_status := case
    when v_invite.used_at is not null then 'used'
    when v_invite.revoked_at is not null then 'revoked'
    when v_invite.expires_at <= now() then 'expired'
    else 'open'
  end;
  return jsonb_build_object(
    'status', v_status,
    'kind', v_invite.kind,
    'team', jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'shortName', v_team.short_name,
      'logoPath', v_team.logo_path, 'colour', v_team.colour
    ),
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

-- A squad link joins a squad only.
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

  select p.id into v_player from public.team_players tp join public.players p on p.id = tp.player_id
    where tp.team_id = v_invite.team_id and p.profile_id = v_me
    limit 1;
  if v_player is not null then
    if p_player_id is not null and p_player_id <> v_player then
      raise exception 'You''re already in this squad' using errcode = '22023';
    end if;
    return v_player;
  end if;

  if p_player_id is not null then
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
  insert into public.team_players (team_id, player_id) values (v_invite.team_id, v_player);
  return v_player;
end;
$$;

-- Managers of a squad the record is in can undo a wrong claim too.
create or replace function public.unlink_player(p_player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.players set profile_id = null
    where id = p_player_id and profile_id is not null
      and (
        profile_id = auth.uid() or owner_id = auth.uid() or public.manages_player(p_player_id)
      );
  if not found then
    raise exception 'Only the player or their team can unlink this account'
      using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.create_owner_invite(uuid) from public, anon;
revoke execute on function public.revoke_owner_invite(uuid) from public, anon;
revoke execute on function public.accept_owner_invite(text, boolean) from public, anon;
grant execute on function public.create_owner_invite(uuid) to authenticated;
grant execute on function public.revoke_owner_invite(uuid) to authenticated;
grant execute on function public.accept_owner_invite(text, boolean) to authenticated;
