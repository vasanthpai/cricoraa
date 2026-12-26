-- The Matches page and the home page's live section (plans/lists-squads-and-speed.md, PR 2).
-- One page of matches at a time, newest or oldest first, with a small score summary, so a list
-- never downloads whole snapshots.
--
-- Security invoker: the caller's own Row Level Security decides what they see, so this can
-- never show a match they couldn't open. "public" lists only public matches that aren't
-- hidden, even to their owner, because that is what visitors see.

-- Lists sort by when the match is played: the fixture's time, or when it was made.
create index matches_played_at_idx on public.matches ((coalesce(scheduled_at, created_at)) desc, id desc);
create index matches_visibility_idx on public.matches (visibility, status);

create function public.list_matches(
  p_scope text default 'public',
  p_status text default null,
  p_overs int default null,
  p_search text default null,
  p_oldest_first boolean default false,
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit int default 20
)
returns table (
  id uuid,
  status text,
  played_at timestamptz,
  tournament_id uuid,
  tournament_name text,
  tournament_slug text,
  home jsonb,
  away jsonb,
  overs int,
  balls_per_over int,
  innings jsonb,
  result jsonb
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_search text := nullif(btrim(p_search), '');
begin
  if p_scope not in ('public', 'mine') then
    raise exception 'scope must be public or mine' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('scheduled', 'live', 'finished') then
    raise exception 'status must be scheduled, live or finished' using errcode = '22023';
  end if;
  if p_scope = 'mine' and auth.uid() is null then
    raise exception 'sign in to see your matches' using errcode = '42501';
  end if;
  if (p_after_at is null) <> (p_after_id is null) then
    raise exception 'give both p_after_at and p_after_id, or neither' using errcode = '22023';
  end if;

  return query
  select
    m.id,
    m.status,
    coalesce(m.scheduled_at, m.created_at) as played_at,
    t.id,
    t.name,
    t.slug,
    jsonb_build_object('id', ht.id, 'name', ht.name, 'short_name', ht.short_name,
      'logo_path', ht.logo_path, 'colour', ht.colour),
    jsonb_build_object('id', at.id, 'name', at.name, 'short_name', at.short_name,
      'logo_path', at.logo_path, 'colour', at.colour),
    (m.playing_conditions ->> 'oversPerInnings')::int,
    coalesce((m.playing_conditions ->> 'ballsPerOver')::int, 6),
    -- Only what a list row shows: who batted, runs, wickets and legal balls per innings.
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'battingSide', i -> 'battingSide', 'runs', i -> 'runs',
        'wickets', i -> 'wickets', 'legalBalls', i -> 'legalBalls'
      )), '[]'::jsonb)
      from jsonb_array_elements(coalesce(s.state -> 'innings', '[]'::jsonb)) i
    ),
    s.state -> 'result'
  from public.matches m
  join public.teams ht on ht.id = m.home_team_id
  join public.teams at on at.id = m.away_team_id
  left join public.tournaments t on t.id = m.tournament_id
  left join public.match_snapshots s on s.match_id = m.id
  where
    case p_scope
      when 'public' then
        m.visibility = 'public'
        and not exists (
          select 1 from public.hidden_pages h
          where h.match_id = m.id or (m.tournament_id is not null and h.tournament_id = m.tournament_id)
        )
      else
        m.created_by = auth.uid()
        or m.scorer_id = auth.uid()
        or m.assigned_scorer_id = auth.uid()
        or public.is_team_manager(m.home_team_id)
        or public.is_team_manager(m.away_team_id)
        or exists (
          select 1 from public.match_players mp join public.players p on p.id = mp.player_id
          where mp.match_id = m.id and p.profile_id = auth.uid()
        )
    end
    -- A quick match before its toss is still being set up; a fixture has a time instead.
    and (m.toss is not null or m.scheduled_at is not null)
    and (
      p_status is null
      or (p_status = 'scheduled' and m.status = 'scheduled')
      or (p_status = 'live' and m.status = 'live')
      or (p_status = 'finished' and m.status in ('completed', 'abandoned'))
    )
    and (p_overs is null or (m.playing_conditions ->> 'oversPerInnings')::int = p_overs)
    and (
      v_search is null
      or ht.name ilike '%' || v_search || '%'
      or ht.short_name ilike '%' || v_search || '%'
      or at.name ilike '%' || v_search || '%'
      or at.short_name ilike '%' || v_search || '%'
      or exists (
        select 1 from public.match_players mp join public.players p on p.id = mp.player_id
        where mp.match_id = m.id and p.name ilike '%' || v_search || '%'
      )
    )
    -- "Load more": everything after the last row shown, in the same order.
    and (
      p_after_at is null
      or (not p_oldest_first and (coalesce(m.scheduled_at, m.created_at), m.id) < (p_after_at, p_after_id))
      or (p_oldest_first and (coalesce(m.scheduled_at, m.created_at), m.id) > (p_after_at, p_after_id))
    )
  order by
    case when p_oldest_first then coalesce(m.scheduled_at, m.created_at) end asc,
    case when p_oldest_first then m.id end asc,
    case when not p_oldest_first then coalesce(m.scheduled_at, m.created_at) end desc,
    case when not p_oldest_first then m.id end desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

revoke all on function public.list_matches(text, text, int, text, boolean, timestamptz, uuid, int) from public;
grant execute on function public.list_matches(text, text, int, text, boolean, timestamptz, uuid, int)
  to anon, authenticated;
