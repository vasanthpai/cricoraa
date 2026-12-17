-- Invite links to join a squad (#72, plan: docs/plans/team-roles-and-invites.md).
--
-- A team shares one link; a player opens it, signs in and joins the squad, or claims the record
-- the team already typed in for them, keeping their stats. Only a SHA-256 hash of each token is
-- stored, so the table never holds a working link. Clients never write `invites` directly: the
-- functions below check everything.

-- ─── Who confirmed being an adult (accounts are for players 18 or over in v0.2) ──
alter table public.profiles add column adult_confirmed_at timestamptz;

-- ─── Invites ─────────────────────────────────────────────────────────────────
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  -- More kinds (team hand-over, fixture scorer) come with team roles and fixture scorers.
  kind text not null default 'squad' check (kind in ('squad')),
  team_id uuid not null references public.teams (id) on delete cascade,
  token_hash bytea not null unique,
  created_by uuid not null references auth.users (id) default auth.uid(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index invites_team_idx on public.invites (team_id);
create index invites_created_by_idx on public.invites (created_by);

alter table public.invites enable row level security;

-- The team's owner sees when their link runs out; nobody sees a token (only its hash is kept).
create policy "invites: team owner reads" on public.invites
  for select using (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );
revoke insert, update, delete on public.invites from anon, authenticated;

create function public.invite_hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(p_token, 'UTF8'));
$$;

-- ─── Player records: who edits them once a player has an account ─────────────
-- Until a player claims their record, whoever typed it in edits it; after that, only the player.
-- Nobody links an account by editing a row: `profile_id` and `owner_id` change only through the
-- functions below.
drop policy "players: insert own" on public.players;
drop policy "players: update own" on public.players;
create policy "players: insert own" on public.players
  for insert with check (owner_id = auth.uid() and profile_id is null);
create policy "players: owner or the player updates" on public.players
  for update
  using ((owner_id = auth.uid() and profile_id is null) or profile_id = auth.uid())
  with check ((owner_id = auth.uid() and profile_id is null) or profile_id = auth.uid());
revoke update on public.players from anon, authenticated;
grant update (name, nickname, batting_style, bowling_style, role, jersey_number)
  on public.players to authenticated;

-- A player can leave a squad themselves.
create policy "team_players: the player leaves" on public.team_players
  for delete using (
    exists (select 1 from public.players p where p.id = player_id and p.profile_id = auth.uid())
  );

-- ─── Making and stopping a link ──────────────────────────────────────────────
-- One working link per team: a new link stops the old one, so "stop the link" is one tap.
create function public.create_squad_invite(p_team_id uuid, p_days int default 7)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_expires timestamptz;
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can make an invite link' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'A link lasts between 1 and 30 days' using errcode = '22023';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'squad' and revoked_at is null;
  -- 128 random bits, URL-safe.
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  v_expires := now() + make_interval(days => p_days);
  insert into public.invites (kind, team_id, token_hash, expires_at)
    values ('squad', p_team_id, public.invite_hash(v_token), v_expires);
  return query select v_token, v_expires;
end;
$$;

create function public.revoke_squad_invite(p_team_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can stop the link' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
    where team_id = p_team_id and kind = 'squad' and revoked_at is null;
end;
$$;

-- ─── Opening a link ──────────────────────────────────────────────────────────
-- What the join page shows. Anyone with the token sees the team's name; only a signed-in user
-- sees the squad's unclaimed names (to pick "Are you one of these?") and their own place in it.
create function public.invite_preview(p_token text) returns jsonb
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
    when v_invite.revoked_at is not null then 'revoked'
    when v_invite.expires_at <= now() then 'expired'
    else 'open'
  end;
  return jsonb_build_object(
    'status', v_status,
    'team', jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'shortName', v_team.short_name,
      'logoPath', v_team.logo_path, 'colour', v_team.colour
    ),
    'expiresAt', v_invite.expires_at,
    'signedIn', v_me is not null,
    'alreadyIn', v_me is not null and exists (
      select 1 from public.team_players tp join public.players p on p.id = tp.player_id
      where tp.team_id = v_team.id and p.profile_id = v_me
    ),
    -- The record this account already has, if any: joining adds it instead of a new one.
    'myPlayer', (
      select jsonb_build_object('id', p.id, 'name', p.name) from public.players p
      where v_me is not null and p.profile_id = v_me
      order by p.created_at desc limit 1
    ),
    'unclaimed', case when v_me is null or v_status <> 'open' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'nickname', p.nickname)
        order by tp.added_at, p.name)
      from public.team_players tp join public.players p on p.id = tp.player_id
      where tp.team_id = v_team.id and p.profile_id is null
    ), '[]'::jsonb) end
  );
end;
$$;

-- ─── Joining ─────────────────────────────────────────────────────────────────
-- Claim `p_player` (an unclaimed record in the squad), or join as the record this account
-- already has, or as a new record named `p_name`. Returns the player's id. Joining twice is
-- harmless: it returns the record already in the squad.
create function public.accept_squad_invite(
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
  -- One join at a time per team, so two people can't claim the same record.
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

-- ─── Undoing a link between a record and an account ──────────────────────────
-- The player, or whoever typed the record in (the team that a wrong claim took it from). The
-- record and every ball it played stay; only the account goes.
create function public.unlink_player(p_player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.players set profile_id = null
    where id = p_player_id and profile_id is not null
      and (profile_id = auth.uid() or owner_id = auth.uid());
  if not found then
    raise exception 'Only the player or the team that added them can unlink this account'
      using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.create_squad_invite(uuid, int) from public, anon;
revoke execute on function public.revoke_squad_invite(uuid) from public, anon;
revoke execute on function public.accept_squad_invite(text, boolean, uuid, text, text)
  from public, anon;
revoke execute on function public.unlink_player(uuid) from public, anon;
grant execute on function public.create_squad_invite(uuid, int) to authenticated;
grant execute on function public.revoke_squad_invite(uuid) to authenticated;
grant execute on function public.accept_squad_invite(text, boolean, uuid, text, text)
  to authenticated;
grant execute on function public.unlink_player(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;
