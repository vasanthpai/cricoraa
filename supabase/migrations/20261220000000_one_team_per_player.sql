-- One team per player, by account as well as by record (#73, plan:
-- docs/plans/team-roles-and-invites.md).
--
-- Until now the check compared player records, so the same person typed in by two teams (two
-- records) could play for both. Once a player has an account, all their records are one person:
-- the check refuses a record whose account already plays for another team in the tournament,
-- and a claim that would make that happen. Records without an account can't be matched
-- reliably by name, so the app only warns about those.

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
    select 1 from public.team_players where team_id = new.team_id and player_id = new.player_id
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

-- "Eagles in Cup" when the account already plays for another team in a tournament where this
-- record plays and the rule is on; otherwise null.
create function public.account_clash(p_player_id uuid, p_profile_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select t.name || ' in ' || tr.name
  from public.tournament_players mine
  join public.tournaments tr on tr.id = mine.tournament_id
  join public.tournament_players other
    on other.tournament_id = mine.tournament_id and other.team_id <> mine.team_id
  join public.players p on p.id = other.player_id and p.profile_id = p_profile_id
  join public.teams t on t.id = other.team_id
  where mine.player_id = p_player_id
    and coalesce(tr.rules ->> 'oneTeamPerPlayer', 'true') <> 'false'
  limit 1;
$$;
revoke execute on function public.account_clash(uuid, uuid) from public, anon, authenticated;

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
