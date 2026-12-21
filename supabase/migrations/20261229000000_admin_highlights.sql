-- Admin panel PR 6, the Promotion tab: totals and highlights from finished public matches, never
-- private or hidden ones. Everything here can already be seen on a public page.
create function public.admin_highlights(p_this_month boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  v_from timestamptz := case when p_this_month then v_month::timestamp at time zone 'Asia/Kolkata' end;
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;

  with finished as (
    select m.id, m.tournament_id, s.state,
           jsonb_build_object('home', h.name, 'away', a.name) as teams
      from public.matches m
      join public.match_snapshots s on s.match_id = m.id and s.result is not null
      -- Started with a first innings, as in admin_overview: not a walkover.
      join public.match_events e on e.match_id = m.id and e.seq = 0 and e.type = 'inningsStart'
      join public.teams h on h.id = m.home_team_id
      join public.teams a on a.id = m.away_team_id
     where m.visibility = 'public'
       and (v_from is null or e.created_at >= v_from)
       and not exists (
         select 1 from public.hidden_pages p
          where p.match_id = m.id or p.tournament_id = m.tournament_id
       )
       -- A public match can belong to a private tournament.
       and not exists (
         select 1 from public.tournaments t
          where t.id = m.tournament_id and t.visibility <> 'public'
       )
  ), innings as (
    select f.id, i.value as inn, i.value ->> 'battingSide' as side, f.teams,
           jsonb_typeof(i.value -> 'superOver') = 'number' as super_over
      from finished f cross join lateral jsonb_array_elements(f.state -> 'innings') i
  ), batting as (
    select i.id, i.super_over, i.teams, i.side, b.key as player_id,
           (b.value ->> 'runs')::int as runs, (b.value ->> 'balls')::int as balls,
           (b.value ->> 'sixes')::int as sixes,
           b.value ->> 'status' not in ('out', 'retiredOut') as not_out
      from innings i cross join lateral jsonb_each(i.inn -> 'batters') b
  ), bowling as (
    select i.id, i.teams, i.side, b.key as player_id,
           (b.value ->> 'runs')::int as runs, (b.value ->> 'wickets')::int as wickets
      from innings i cross join lateral jsonb_each(i.inn -> 'bowlers') b
     where not i.super_over
  )
  select jsonb_build_object(
    'from', case when p_this_month then v_month end,
    'matches', (select count(*) from finished),
    'balls', (select coalesce(sum((inn ->> 'legalBalls')::int), 0) from innings),
    'runs', (select coalesce(sum((inn ->> 'runs')::int), 0) from innings),
    'wickets', (select coalesce(sum((inn ->> 'wickets')::int), 0) from innings),
    'sixes', (select coalesce(sum(sixes), 0) from batting),
    -- Records leave out super overs, like the tournament stats.
    'highestTotal', (
      select jsonb_build_object('matchId', id, 'runs', (inn ->> 'runs')::int,
               'wickets', (inn ->> 'wickets')::int, 'team', teams ->> side,
               'against', teams ->> case side when 'home' then 'away' else 'home' end)
        from innings where not super_over
       order by (inn ->> 'runs')::int desc, (inn ->> 'wickets')::int, id limit 1
    ),
    'highestScore', (
      select jsonb_build_object('matchId', b.id, 'runs', b.runs, 'balls', b.balls,
               'notOut', b.not_out, 'player', p.name, 'team', b.teams ->> b.side,
               'against', b.teams ->> case b.side when 'home' then 'away' else 'home' end)
        from batting b join public.players p on p.id::text = b.player_id
       where not b.super_over and b.runs > 0
       order by b.runs desc, b.balls, b.id limit 1
    ),
    'bestBowling', (
      select jsonb_build_object('matchId', b.id, 'wickets', b.wickets, 'runs', b.runs,
               'player', p.name, 'against', b.teams ->> b.side,
               'team', b.teams ->> case b.side when 'home' then 'away' else 'home' end)
        from bowling b join public.players p on p.id::text = b.player_id
       where b.wickets > 0
       order by b.wickets desc, b.runs, b.id limit 1
    ),
    'busiest', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.matches desc, x.name), '[]'::jsonb)
        from (
          select t.name, t.slug, count(*) as matches
            from finished f join public.tournaments t on t.id = f.tournament_id
           group by t.id order by count(*) desc, t.name limit 3
        ) x
    )
  ) into v_result;
  return v_result;
end;
$$;
revoke execute on function public.admin_highlights(boolean) from public, anon;
grant execute on function public.admin_highlights(boolean) to authenticated;
