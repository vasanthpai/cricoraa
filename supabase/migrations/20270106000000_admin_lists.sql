-- Admin lists (plans/lists-squads-and-speed.md, PR 4): every match and every tournament, a page
-- at a time with page numbers, so an admin no longer needs the match ID from the scorer.
--
-- The admin rules of ADR 0021 hold here too: a private match shows its ID, status, times and
-- entry count only, unless its people asked for help; a private tournament shows no name,
-- link or organizer. Search by name finds only what the admin may already see; the ID finds all.

create function public.admin_list_matches(
  p_status text default null,
  p_problem text default null,
  p_search text default null,
  p_page int default 1
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_search text := lower(nullif(btrim(p_search), ''));
  v_size constant int := 25;
  v_page int := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('scheduled', 'live', 'completed', 'abandoned') then
    raise exception 'status must be scheduled, live, completed or abandoned' using errcode = '22023';
  end if;
  if p_problem is not null and p_problem not in ('refused', 'lock', 'help', 'hidden') then
    raise exception 'problem must be refused, lock, help or hidden' using errcode = '22023';
  end if;

  with found as (
    select m.*,
      coalesce(m.scheduled_at, m.created_at) as played_at,
      public.help_is_open(m.id) as help,
      -- The same as "Refused balls" in System health: in the last day, and no ball got through
      -- after it. Another phone holding the match is the lock, not a refusal.
      exists (
        select 1 from public.sync_refusals r
         where r.match_id = m.id and r.reason <> 'lockHeld'
           and r.last_at >= now() - interval '24 hours'
           and not exists (
             select 1 from public.match_events e where e.match_id = m.id and e.created_at > r.last_at
           )
      ) as refused,
      exists (
        select 1 from public.hidden_pages h
         where h.match_id = m.id or h.tournament_id = m.tournament_id
      ) as hidden
    from public.matches m
    where p_status is null or m.status = p_status
  ), shown as (
    select f.*,
      f.visibility = 'public' or f.help as teams_shown,
      t.visibility = 'public' as tournament_shown,
      t.name as tournament_name,
      h.name as home_name, a.name as away_name
    from found f
    left join public.teams h on h.id = f.home_team_id
    left join public.teams a on a.id = f.away_team_id
    left join public.tournaments t on t.id = f.tournament_id
  ), picked as (
    select * from shown s
    where (
        p_problem is null
        or (p_problem = 'refused' and s.refused)
        or (p_problem = 'lock' and s.scorer_device_id is not null)
        or (p_problem = 'help' and s.help)
        or (p_problem = 'hidden' and s.hidden)
      )
      and (
        v_search is null
        or s.id::text like v_search || '%'
        or (s.teams_shown and (s.home_name ilike '%' || v_search || '%' or s.away_name ilike '%' || v_search || '%'))
        or (s.tournament_shown and s.tournament_name ilike '%' || v_search || '%')
      )
  ), one_page as (
    select * from picked
     order by played_at desc, id desc
     offset (v_page - 1) * v_size limit v_size
  )
  select jsonb_build_object(
    'total', (select count(*) from picked),
    'pageSize', v_size,
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'matchId', p.id,
        'status', p.status,
        'visibility', p.visibility,
        'playedAt', p.played_at,
        'teams', case when p.teams_shown then jsonb_build_array(p.home_name, p.away_name) end,
        'tournament', case when p.tournament_shown then p.tournament_name end,
        'events', (select count(*) from public.match_events e where e.match_id = p.id),
        'lastBallAt', (
          select created_at from public.match_events e where e.match_id = p.id
           order by seq desc limit 1
        ),
        'lock', case
          when p.scorer_device_id is null then null
          when p.scorer_lock_expires_at > now() then 'active'
          else 'idle'
        end,
        'help', p.help,
        'refused', p.refused,
        'hidden', p.hidden
      ) order by p.played_at desc, p.id desc), '[]'::jsonb)
      from one_page p
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.admin_list_matches(text, text, text, int) from public, anon;
grant execute on function public.admin_list_matches(text, text, text, int) to authenticated;

create function public.admin_list_tournaments(
  p_status text default null,
  p_search text default null,
  p_page int default 1
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_search text := lower(nullif(btrim(p_search), ''));
  v_size constant int := 25;
  v_page int := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('draft', 'live', 'completed') then
    raise exception 'status must be draft, live or completed' using errcode = '22023';
  end if;

  with picked as (
    select t.*, t.visibility = 'public' as shown
    from public.tournaments t
    where (p_status is null or t.status = p_status)
      and (
        v_search is null
        or t.id::text like v_search || '%'
        or (t.visibility = 'public' and (
          t.name ilike '%' || v_search || '%'
          or t.slug like '%' || v_search || '%'
          or t.ground ilike '%' || v_search || '%'
          or t.organizer_name ilike '%' || v_search || '%'
        ))
      )
  ), one_page as (
    select * from picked
     order by created_at desc, id desc
     offset (v_page - 1) * v_size limit v_size
  )
  select jsonb_build_object(
    'total', (select count(*) from picked),
    'pageSize', v_size,
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'tournamentId', p.id,
        'status', p.status,
        'visibility', p.visibility,
        'createdAt', p.created_at,
        'startsOn', p.starts_on,
        'endsOn', p.ends_on,
        'name', case when p.shown then p.name end,
        'slug', case when p.shown then p.slug end,
        'organizer', case when p.shown then p.organizer_name end,
        'teams', (select count(*) from public.tournament_teams tt where tt.tournament_id = p.id),
        'matches', (select count(*) from public.matches m where m.tournament_id = p.id),
        'finished', (
          select count(*) from public.matches m
           where m.tournament_id = p.id and m.status in ('completed', 'abandoned')
        ),
        'hidden', exists (select 1 from public.hidden_pages h where h.tournament_id = p.id)
      ) order by p.created_at desc, p.id desc), '[]'::jsonb)
      from one_page p
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.admin_list_tournaments(text, text, int) from public, anon;
grant execute on function public.admin_list_tournaments(text, text, int) to authenticated;
