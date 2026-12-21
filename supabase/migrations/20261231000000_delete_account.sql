-- Deleting an account (ADR 0023): the person is erased and the cricket stays.
--
-- The `delete-account` edge function calls, in this order: erase_account (our data, one
-- transaction), orphan_images (files to remove), Supabase's soft delete of the sign-in, and
-- clear_erased_sign_ins (what that leaves behind). The sign-in goes near the end because nobody
-- can try again without it. The auth.users row stays, with only a random ID, so everything that
-- points to it keeps working.

-- Fail the deploy, not someone's deletion, if this role may not clean Supabase's own tables.
do $$
begin
  if not has_table_privilege('auth.audit_log_entries', 'delete')
     or not has_table_privilege('auth.flow_state', 'delete')
  then
    raise exception 'Deleting an account needs delete on auth.audit_log_entries and auth.flow_state';
  end if;
end;
$$;

-- What goes with an account: whatever nobody else has a part in. Everything else stays.
-- Used by the preview and by the deletion, so the page can't promise something else.
create function public.goes_with_account(p_user_id uuid) returns table (kind text, id uuid)
language sql stable security definer set search_path = '' as $$
  with others_team as (
    -- Teams someone else runs or plays for. An erased account has no profile and doesn't count.
    select t.id from public.teams t
     where exists (select 1 from public.profiles p where p.id = t.owner_id and p.id <> p_user_id)
        or exists (
          select 1 from public.team_players tp join public.players pl on pl.id = tp.player_id
           where tp.team_id = t.id and pl.profile_id <> p_user_id
        )
  ), others_match as (
    select m.id, m.tournament_id from public.matches m
     where (
         m.created_by = p_user_id
         or m.tournament_id in (select t.id from public.tournaments t where t.owner_id = p_user_id)
       )
       and (
         m.assigned_scorer_id <> p_user_id
         or m.home_team_id in (select o.id from others_team o)
         or m.away_team_id in (select o.id from others_team o)
         or exists (
           select 1 from public.match_players mp join public.players pl on pl.id = mp.player_id
            where mp.match_id = m.id and pl.profile_id <> p_user_id
         )
       )
  ), my_tournament as (
    select t.id from public.tournaments t
     where t.owner_id = p_user_id
       and (
         not exists (select 1 from public.matches m where m.tournament_id = t.id)
         or (
           t.visibility = 'private'
           and not exists (select 1 from others_match o where o.tournament_id = t.id)
           and not exists (
             select 1 from public.tournament_teams tt
              where tt.tournament_id = t.id and tt.team_id in (select o.id from others_team o)
           )
           and not exists (
             select 1 from public.tournament_players tp
               join public.players pl on pl.id = tp.player_id
              where tp.tournament_id = t.id and pl.profile_id <> p_user_id
           )
         )
       )
  ), my_match as (
    select m.id from public.matches m
     where m.tournament_id in (select t.id from my_tournament t)
        or (
          m.tournament_id is null and m.created_by = p_user_id and m.visibility = 'private'
          and not exists (select 1 from others_match o where o.id = m.id)
        )
  ), my_team as (
    select t.id from public.teams t
     where t.owner_id = p_user_id
       and t.id not in (select o.id from others_team o)
       and not exists (
         select 1 from public.matches m
          where t.id in (m.home_team_id, m.away_team_id)
            and m.id not in (select mm.id from my_match mm)
       )
       and not exists (
         select 1 from public.tournament_teams tt
          where tt.team_id = t.id and tt.tournament_id not in (select mt.id from my_tournament mt)
       )
  ), my_player as (
    -- Records they typed in, or their own, that no remaining team, squad or match uses.
    select pl.id from public.players pl
     where (pl.owner_id = p_user_id or pl.profile_id = p_user_id)
       and (pl.profile_id is null or pl.profile_id = p_user_id)
       and not exists (
         select 1 from public.team_players tp
          where tp.player_id = pl.id and tp.team_id not in (select t.id from my_team t)
       )
       and not exists (
         select 1 from public.tournament_players tp
          where tp.player_id = pl.id and tp.tournament_id not in (select t.id from my_tournament t)
       )
       and not exists (
         select 1 from public.match_players mp
          where mp.player_id = pl.id and mp.match_id not in (select m.id from my_match m)
       )
  )
  select 'tournament', t.id from my_tournament t
  union all select 'match', m.id from my_match m
  union all select 'team', t.id from my_team t
  union all select 'player', p.id from my_player p;
$$;
revoke execute on function public.goes_with_account(uuid) from public, anon, authenticated;

-- What the page shows before anything is deleted, by name.
create function public.account_deletion_preview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_gone jsonb;
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select coalesce(jsonb_object_agg(g.kind, g.ids), '{}'::jsonb) into v_gone
    from (
      select kind, jsonb_agg(id) as ids from public.goes_with_account(v_me) group by kind
    ) g;
  return jsonb_build_object(
    'isAdmin', exists (select 1 from public.platform_admins where user_id = v_me),
    'playerNames', coalesce((
      select jsonb_agg(distinct p.name) from public.players p
       where p.profile_id = v_me and not coalesce(v_gone -> 'player', '[]') ? p.id::text
    ), '[]'::jsonb),
    'deleted', jsonb_build_object(
      'tournaments', coalesce((
        select jsonb_agg(t.name order by t.name) from public.tournaments t
         where coalesce(v_gone -> 'tournament', '[]') ? t.id::text
      ), '[]'::jsonb),
      'teams', coalesce((
        select jsonb_agg(t.name order by t.name) from public.teams t
         where coalesce(v_gone -> 'team', '[]') ? t.id::text
      ), '[]'::jsonb),
      'matches', jsonb_array_length(coalesce(v_gone -> 'match', '[]'))
    ),
    -- What stays without them, so what they may want to hand over first.
    'left', jsonb_build_object(
      'tournaments', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
          from public.tournaments t
         where t.owner_id = v_me and t.status <> 'completed'
           and not coalesce(v_gone -> 'tournament', '[]') ? t.id::text
      ), '[]'::jsonb),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
          from public.teams t
         where t.owner_id = v_me and not coalesce(v_gone -> 'team', '[]') ? t.id::text
      ), '[]'::jsonb),
      'matchesToScore', (
        select count(*) from public.matches m
         where m.assigned_scorer_id = v_me and m.status not in ('completed', 'abandoned')
      )
    )
  );
end;
$$;
revoke execute on function public.account_deletion_preview() from public, anon;
grant execute on function public.account_deletion_preview() to authenticated;

-- Our part, in one transaction. Safe to run again: the second time there is nothing left to do.
create function public.erase_account(p_user_id uuid, p_keep_name boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_tournaments uuid[];
  v_matches uuid[];
  v_teams uuid[];
  v_players uuid[];
  v_mine uuid[];
begin
  if exists (select 1 from public.platform_admins where user_id = p_user_id) then
    raise exception 'Remove this account from the admins first' using errcode = '22023';
  end if;
  select btrim(display_name) into v_name from public.profiles where id = p_user_id for update;

  select array_agg(id) filter (where kind = 'tournament'), array_agg(id) filter (where kind = 'match'),
         array_agg(id) filter (where kind = 'team'), array_agg(id) filter (where kind = 'player')
    into v_tournaments, v_matches, v_teams, v_players
    from public.goes_with_account(p_user_id);

  -- The one exception to "events are never deleted": matches nobody else has a part in.
  delete from public.matches where id = any (v_matches);
  delete from public.stage_entrants where tournament_id = any (v_tournaments);
  delete from public.tournaments where id = any (v_tournaments);
  delete from public.teams where id = any (v_teams);
  -- Records that no team or match uses any more.
  delete from public.players where id = any (v_players);

  v_mine := array(select id from public.players where profile_id = p_user_id);
  if not coalesce(p_keep_name, false) then
    update public.players
       set name = 'Former player', nickname = null, role = null, batting_style = null,
           bowling_style = null, jersey_number = null
     where id = any (v_mine);
    update public.match_changes
       set before = case when before ->> 'id' = any (v_mine::text[])
             then jsonb_set(before, '{name}', '"Former player"') else before end,
           after = case when after ->> 'id' = any (v_mine::text[])
             then jsonb_set(after, '{name}', '"Former player"') else after end
     where kind = 'player'
       and (before ->> 'id' = any (v_mine::text[]) or after ->> 'id' = any (v_mine::text[]));
  end if;

  delete from public.team_contacts c using public.teams t
   where t.id = c.team_id and t.owner_id = p_user_id;
  update public.tournaments set organizer_name = null
   where owner_id = p_user_id and lower(btrim(organizer_name)) = lower(v_name);

  update public.matches set assigned_scorer_id = null where assigned_scorer_id = p_user_id;
  update public.matches
     set scorer_id = null, scorer_device_id = null, scorer_lock_expires_at = null
   where scorer_id = p_user_id;
  delete from public.support_requests where asked_by = p_user_id;
  update public.invites set revoked_at = now()
   where created_by = p_user_id and revoked_at is null and used_at is null;

  -- Unlinks their player record too (players.profile_id is set null).
  delete from public.profiles where id = p_user_id;
end;
$$;
revoke execute on function public.erase_account(uuid, boolean) from public, anon, authenticated;
grant execute on function public.erase_account(uuid, boolean) to service_role;

-- Pictures whose team or tournament is gone. Any of them, not only this account's, so a file that
-- couldn't be removed goes with the next deletion.
create function public.orphan_images() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'images'
     and case split_part(o.name, '/', 1)
       when 'teams' then not exists (
         select 1 from public.teams t where t.id::text = split_part(o.name, '/', 2)
       )
       when 'tournaments' then not exists (
         select 1 from public.tournaments t where t.id::text = split_part(o.name, '/', 2)
       )
       else false
     end
   order by o.name
   limit 1000;
$$;
revoke execute on function public.orphan_images() from public, anon, authenticated;
grant execute on function public.orphan_images() to service_role;

-- Supabase's soft delete leaves the sign-in log, which has the email (even of the deletion
-- itself), and half-finished sign-ins, which can hold Google tokens. Clears them for every erased
-- account, so one that failed is finished by the next.
create function public.clear_erased_sign_ins() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_erased text[] := array(select id::text from auth.users where deleted_at is not null);
begin
  delete from auth.audit_log_entries
   where payload ->> 'actor_id' = any (v_erased)
      or payload -> 'traits' ->> 'user_id' = any (v_erased);
  delete from auth.flow_state where user_id::text = any (v_erased);
end;
$$;
revoke execute on function public.clear_erased_sign_ins() from public, anon, authenticated;
grant execute on function public.clear_erased_sign_ins() to service_role;
