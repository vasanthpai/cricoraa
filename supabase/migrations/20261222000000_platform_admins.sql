-- Admin panel v1, part 1 (docs/plans/admin-panel.md, ADR 0021): who is a platform admin, and the
-- growth figures on the Overview tab.

-- ─── Platform admins ─────────────────────────────────────────────────────────
-- Rows are added by hand in the Supabase SQL editor, never by the app: there is no policy, and
-- clients have no privileges on the table at all.
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from public, anon, authenticated;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;
revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- The overview counts recent events.
create index match_events_created_at_idx on public.match_events (created_at);

-- ─── Overview ────────────────────────────────────────────────────────────────
-- Counts only: no names, emails or ids leave this function. Days are India's. Each figure comes
-- with the same stretch of time just before it ("today so far" against "yesterday by now").
--
-- A match counts as started at its first ball sequence (the first inningsStart), so fixtures
-- waiting in a schedule and walkovers don't inflate the numbers.
create function public.admin_overview(p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from timestamptz;
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'Choose between 1 and 90 days' using errcode = '22023';
  end if;
  v_from := (v_today - (p_days - 1))::timestamp at time zone 'Asia/Kolkata';
  v_prev_from := v_from - make_interval(days => p_days);
  v_prev_to := now() - make_interval(days => p_days);

  with started as (
    select e.match_id, e.created_at as at
      from public.match_events e
     where e.seq = 0 and e.type = 'inningsStart'
  ), recent as (
    select e.type, e.created_by, e.created_at as at
      from public.match_events e
     where e.created_at >= v_prev_from
  ), figures (key, now_count, before_count) as (
    select 'matchesStarted',
           count(*) filter (where at >= v_from),
           count(*) filter (where at >= v_prev_from and at < v_prev_to)
      from started
    union all
    select 'matchesFinished',
           count(*) filter (where s.updated_at >= v_from),
           count(*) filter (where s.updated_at >= v_prev_from and s.updated_at < v_prev_to)
      from public.match_snapshots s join started using (match_id)
     where s.result is not null
    union all
    select 'balls',
           count(*) filter (where at >= v_from), count(*) filter (where at < v_prev_to)
      from recent where type = 'ball'
    union all
    select 'activeScorers',
           count(distinct created_by) filter (where at >= v_from),
           count(distinct created_by) filter (where at < v_prev_to)
      from recent
    union all
    select 'newAccounts',
           count(*) filter (where created_at >= v_from),
           count(*) filter (where created_at >= v_prev_from and created_at < v_prev_to)
      from public.profiles
    union all
    select 'newTournaments',
           count(*) filter (where created_at >= v_from),
           count(*) filter (where created_at >= v_prev_from and created_at < v_prev_to)
      from public.tournaments
  )
  select jsonb_build_object(
    'figures', (
      select jsonb_object_agg(key, jsonb_build_object('now', now_count, 'before', before_count))
        from figures
    ),
    'tournamentsLive', (select count(*) from public.tournaments where status = 'live'),
    'matchesLive', (select count(*) from public.matches where status = 'live'),
    -- Always 30 days, also the empty ones, oldest first.
    'perDay', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'matches', coalesce(c.n, 0)) order by d.day)
        from (
          select v_today - back as day from generate_series(0, 29) as back
        ) d
        left join (
          select (at at time zone 'Asia/Kolkata')::date as day, count(*) as n
            from started group by 1
        ) c on c.day = d.day
    ),
    'formats', (
      select coalesce(jsonb_agg(to_jsonb(f) order by f.matches desc, f.overs, f.players), '[]'::jsonb)
        from (
          select (m.playing_conditions ->> 'oversPerInnings')::int as overs,
                 (m.playing_conditions ->> 'playersPerSide')::int as players,
                 count(*) as matches
            from started join public.matches m on m.id = started.match_id
           where started.at >= v_from
           group by 1, 2
           order by count(*) desc, 1, 2
           limit 6
        ) f
    )
  ) into v_result;
  return v_result;
end;
$$;
revoke execute on function public.admin_overview(int) from public, anon;
grant execute on function public.admin_overview(int) to authenticated;
