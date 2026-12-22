-- The blog (plan: docs/plans/blog.md, #81): posts that admins write, and stats blocks that show
-- live figures from public matches.

-- ─── Posts ───────────────────────────────────────────────────────────────────
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  -- The link: /blog/<slug>.
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  -- One line for the list, the link preview and search results.
  summary text not null default '' check (char_length(summary) <= 300),
  -- Markdown, shown with HTML switched off.
  body text not null default '' check (char_length(body) <= 100000),
  cover_path text check (cover_path ~ '^posts/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|png)$'),
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- Readers see a published post from this moment: scheduling needs no timer.
  publish_at timestamptz,
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or publish_at is not null)
);
create index posts_published_idx on public.posts (publish_at desc) where status = 'published';
create index posts_author_idx on public.posts (author_id);
alter table public.posts enable row level security;

create function public.touch_post() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger posts_touch before update on public.posts
  for each row execute function public.touch_post();

-- Readers never see who wrote a post: there is one author column, for us.
revoke all on public.posts from anon, authenticated;
grant select (id, slug, title, summary, body, cover_path, status, publish_at, created_at, updated_at)
  on public.posts to anon, authenticated;
grant insert (slug, title, summary, body, cover_path, status, publish_at),
      update (slug, title, summary, body, cover_path, status, publish_at), delete
  on public.posts to authenticated;

-- Two policies, because is_platform_admin() isn't open to signed-out visitors.
create policy "posts: everyone reads what is published" on public.posts
  for select to anon, authenticated using (status = 'published' and publish_at <= now());
create policy "posts: admins manage" on public.posts
  for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ─── Players left out of stats blocks, on request ────────────────────────────
create table public.excluded_players (
  player_id uuid primary key references public.players (id) on delete cascade,
  excluded_at timestamptz not null default now()
);
alter table public.excluded_players enable row level security;
revoke all on public.excluded_players from anon, authenticated;
grant select, insert, delete on public.excluded_players to authenticated;
create policy "excluded_players: admins manage" on public.excluded_players
  for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ─── Covers ──────────────────────────────────────────────────────────────────
create or replace function public.owns_image(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_name ~ '^matches/[0-9a-f-]{36}\.jpg$' then exists (
      select 1 from public.matches m
      where m.id::text = substring(p_name from 9 for 36)
        and m.visibility = 'public'
        and (m.created_by = auth.uid() or m.assigned_scorer_id = auth.uid())
    )
    when p_name ~ '^posts/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$' then
      exists (select 1 from public.platform_admins where user_id = auth.uid())
    else p_name ~ '^(teams|tournaments)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
      and case split_part(p_name, '/', 1)
        when 'teams' then public.is_team_manager(split_part(p_name, '/', 2)::uuid)
        else exists (
          select 1 from public.tournaments t
          where t.id::text = split_part(p_name, '/', 2) and t.owner_id = auth.uid()
        )
      end
  end;
$$;

create or replace function public.orphan_images() returns setof text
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
       when 'matches' then not exists (
         select 1 from public.matches m where m.id::text = substring(o.name from 9 for 36)
       )
       when 'posts' then not exists (
         select 1 from public.posts p where p.id::text = split_part(o.name, '/', 2)
       )
       else false
     end
   order by o.name
   limit 1000;
$$;

-- ─── Stats blocks ────────────────────────────────────────────────────────────
-- One block of a post, answered from public matches only, as on the Promotion tab:
--   {"kind": "leaderboard", "what": "runs" | "wickets" | "sixes" | "fours",
--    "tournament"?: slug, "format"?: overs per innings, "period"?: "2026-12" | "2026" | "all",
--    "limit"?: 1–20}
--   {"kind": "records", "what": "highestScores" | "bestBowling" | "highestTotals" | "biggestChases", …}
--   {"kind": "stat", "what": "matches" | "runs" | "wickets" | "sixes" | "fours" | "balls", …}
-- Players are named only when linked to an account, because accounts are 18 or over; others show
-- by their team. Players an admin excluded are left out. Super overs don't count.
create function public.blog_stat(p_block jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text := p_block ->> 'kind';
  v_what text := p_block ->> 'what';
  v_period text := coalesce(nullif(p_block ->> 'period', ''), 'all');
  v_limit int := coalesce((p_block ->> 'limit')::int, 10);
  v_format int := (p_block ->> 'format')::int;
  v_tournament uuid;
  v_from timestamptz;
  v_to timestamptz;
  v_result jsonb;
begin
  if v_kind is null or v_kind not in ('leaderboard', 'records', 'stat')
     or v_what is null
     or (v_kind = 'leaderboard' and v_what not in ('runs', 'wickets', 'sixes', 'fours'))
     or (v_kind = 'records'
         and v_what not in ('highestScores', 'bestBowling', 'highestTotals', 'biggestChases'))
     or (v_kind = 'stat' and v_what not in ('matches', 'runs', 'wickets', 'sixes', 'fours', 'balls'))
  then
    raise exception 'Unknown stats block' using errcode = '22023';
  end if;
  if v_limit not between 1 and 20 then
    raise exception 'A block lists 1 to 20 rows' using errcode = '22023';
  end if;
  if v_period ~ '^\d{4}-\d{2}$' then
    v_from := (v_period || '-01')::timestamp at time zone 'Asia/Kolkata';
    v_to := ((v_period || '-01')::date + interval '1 month')::timestamp at time zone 'Asia/Kolkata';
  elsif v_period ~ '^\d{4}$' then
    v_from := (v_period || '-01-01')::timestamp at time zone 'Asia/Kolkata';
    v_to := ((v_period || '-01-01')::date + interval '1 year')::timestamp at time zone 'Asia/Kolkata';
  elsif v_period <> 'all' then
    raise exception 'Period: a month (2026-12), a year (2026) or all' using errcode = '22023';
  end if;
  if p_block ? 'tournament' then
    select id into v_tournament from public.tournaments
     where slug = p_block ->> 'tournament' and visibility = 'public';
    if v_tournament is null then
      raise exception 'No public tournament with that link' using errcode = '22023';
    end if;
  end if;

  with finished as (
    select m.id, m.tournament_id, s.state,
           jsonb_build_object('home', h.name, 'away', a.name) as teams
      from public.matches m
      join public.match_snapshots s on s.match_id = m.id and s.result is not null
      join public.match_events e on e.match_id = m.id and e.seq = 0 and e.type = 'inningsStart'
      join public.teams h on h.id = m.home_team_id
      join public.teams a on a.id = m.away_team_id
     where m.visibility = 'public'
       and (v_from is null or (e.created_at >= v_from and e.created_at < v_to))
       and (v_tournament is null or m.tournament_id = v_tournament)
       and (v_format is null or (s.state -> 'conditions' ->> 'oversPerInnings')::int = v_format)
       and not exists (
         select 1 from public.hidden_pages p
          where p.match_id = m.id or p.tournament_id = m.tournament_id
       )
       and not exists (
         select 1 from public.tournaments t
          where t.id = m.tournament_id and t.visibility <> 'public'
       )
  ), innings as (
    select f.id, i.value as inn, i.value ->> 'battingSide' as side, f.teams, f.state
      from finished f cross join lateral jsonb_array_elements(f.state -> 'innings') i
     where jsonb_typeof(i.value -> 'superOver') is distinct from 'number'
  ), batting as (
    select i.id, i.teams ->> i.side as team,
           i.teams ->> case i.side when 'home' then 'away' else 'home' end as against,
           b.key as player_id, (b.value ->> 'runs')::int as runs, (b.value ->> 'balls')::int as balls,
           (b.value ->> 'fours')::int as fours, (b.value ->> 'sixes')::int as sixes,
           b.value ->> 'status' not in ('out', 'retiredOut') as not_out
      from innings i cross join lateral jsonb_each(i.inn -> 'batters') b
  ), bowling as (
    select i.id, i.teams ->> case i.side when 'home' then 'away' else 'home' end as team,
           i.teams ->> i.side as against,
           b.key as player_id, (b.value ->> 'runs')::int as runs,
           (b.value ->> 'wickets')::int as wickets
      from innings i cross join lateral jsonb_each(i.inn -> 'bowlers') b
  ), people as (
    -- How a player is shown: by name if they have an account, else by team. Excluded: not at all.
    select p.id::text as player_id, case when p.profile_id is not null then p.name end as name,
           case when p.profile_id is not null then p.id end as link
      from public.players p
     where not exists (select 1 from public.excluded_players x where x.player_id = p.id)
  ), board as (
    select pe.player_id, pe.name, pe.link,
           (array_agg(x.team order by x.id))[1] as team, count(distinct x.id) as matches,
           sum(x.value) as value
      from (
        select id, team, player_id,
               case v_what when 'runs' then runs when 'sixes' then sixes when 'fours' then fours end as value
          from batting where v_what in ('runs', 'sixes', 'fours')
        union all
        select id, team, player_id, wickets from bowling where v_what = 'wickets'
      ) x
      join people pe on pe.player_id = x.player_id
     group by pe.player_id, pe.name, pe.link
    having sum(x.value) > 0
  )
  select case v_kind
    when 'stat' then jsonb_build_object('value', case v_what
      when 'matches' then (select count(*) from finished)
      when 'runs' then (select coalesce(sum((inn ->> 'runs')::int), 0) from innings)
      when 'wickets' then (select coalesce(sum((inn ->> 'wickets')::int), 0) from innings)
      when 'balls' then (select coalesce(sum((inn ->> 'legalBalls')::int), 0) from innings)
      when 'sixes' then (select coalesce(sum(sixes), 0) from batting)
      when 'fours' then (select coalesce(sum(fours), 0) from batting)
    end)
    when 'leaderboard' then jsonb_build_object('rows', coalesce((
      select jsonb_agg(jsonb_build_object('player', name, 'playerId', link, 'team', team,
               'matches', matches, 'value', value) order by value desc, matches, team, player_id)
        from (select * from board order by value desc, matches, team, player_id limit v_limit) t
    ), '[]'::jsonb))
    else jsonb_build_object('rows', coalesce(case v_what
      when 'highestScores' then (
        select jsonb_agg(r order by (r ->> 'runs')::int desc, (r ->> 'balls')::int)
          from (
            select jsonb_build_object('matchId', b.id, 'player', pe.name, 'playerId', pe.link,
                     'team', b.team, 'against', b.against, 'runs', b.runs, 'balls', b.balls,
                     'notOut', b.not_out) as r
              from batting b join people pe on pe.player_id = b.player_id
             where b.runs > 0
             order by b.runs desc, b.balls, b.id limit v_limit
          ) x)
      when 'bestBowling' then (
        select jsonb_agg(r order by (r ->> 'wickets')::int desc, (r ->> 'runs')::int)
          from (
            select jsonb_build_object('matchId', b.id, 'player', pe.name, 'playerId', pe.link,
                     'team', b.team, 'against', b.against, 'wickets', b.wickets, 'runs', b.runs) as r
              from bowling b join people pe on pe.player_id = b.player_id
             where b.wickets > 0
             order by b.wickets desc, b.runs, b.id limit v_limit
          ) x)
      when 'highestTotals' then (
        select jsonb_agg(r order by (r ->> 'runs')::int desc, (r ->> 'wickets')::int)
          from (
            select jsonb_build_object('matchId', id, 'team', teams ->> side,
                     'against', teams ->> case side when 'home' then 'away' else 'home' end,
                     'runs', (inn ->> 'runs')::int, 'wickets', (inn ->> 'wickets')::int,
                     'balls', (inn ->> 'legalBalls')::int) as r
              from innings
             order by (inn ->> 'runs')::int desc, (inn ->> 'wickets')::int, id limit v_limit
          ) x)
      else (
        -- Chases the batting side won, biggest target first.
        select jsonb_agg(r order by (r ->> 'target')::int desc, (r ->> 'balls')::int)
          from (
            select jsonb_build_object('matchId', id, 'team', teams ->> side,
                     'against', teams ->> case side when 'home' then 'away' else 'home' end,
                     'target', (inn ->> 'target')::int, 'runs', (inn ->> 'runs')::int,
                     'wickets', (inn ->> 'wickets')::int, 'balls', (inn ->> 'legalBalls')::int) as r
              from innings
             where inn ->> 'target' is not null
               and state -> 'result' ->> 'kind' = 'win' and state -> 'result' ->> 'winner' = side
             order by (inn ->> 'target')::int desc, (inn ->> 'legalBalls')::int, id limit v_limit
          ) x)
    end, '[]'::jsonb))
  end into v_result;
  return v_result;
end;
$$;
revoke execute on function public.blog_stat(jsonb) from public;
grant execute on function public.blog_stat(jsonb) to anon, authenticated;
