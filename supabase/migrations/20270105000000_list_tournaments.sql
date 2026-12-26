-- The Tournaments page (plans/lists-squads-and-speed.md, PR 3): one page of tournaments at a
-- time, with filters, search and two orders.
--
-- Security invoker, like list_matches: the caller's Row Level Security decides what they see.
-- "public" lists only public tournaments that aren't hidden, the same for everyone.

create index tournaments_created_idx on public.tournaments (created_at desc, id desc);
create index tournaments_visibility_idx on public.tournaments (visibility, status);

create function public.list_tournaments(
  p_scope text default 'public',
  p_status text default null,
  p_search text default null,
  p_by_start boolean default false,
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit int default 20
)
returns table (
  id uuid,
  name text,
  slug text,
  status text,
  starts_on date,
  ends_on date,
  ground text,
  logo_path text,
  organizer_name text,
  team_count int,
  sort_at timestamptz
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_search text := nullif(btrim(p_search), '');
begin
  if p_scope not in ('public', 'mine') then
    raise exception 'scope must be public or mine' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('upcoming', 'live', 'finished') then
    raise exception 'status must be upcoming, live or finished' using errcode = '22023';
  end if;
  if p_scope = 'mine' and auth.uid() is null then
    raise exception 'sign in to see your tournaments' using errcode = '42501';
  end if;
  if (p_after_at is null) <> (p_after_id is null) then
    raise exception 'give both p_after_at and p_after_id, or neither' using errcode = '22023';
  end if;

  return query
  select l.id, l.name, l.slug, l.status, l.starts_on, l.ends_on, l.ground, l.logo_path,
    l.organizer_name, l.team_count, l.sort_at
  from (
    select t.*,
      (select count(*)::int from public.tournament_teams tt where tt.tournament_id = t.id) as team_count,
      -- By start date: when it starts (a tournament without dates counts from when it was made).
      case when p_by_start then coalesce(t.starts_on::timestamptz, t.created_at) else t.created_at end
        as sort_at
    from public.tournaments t
    where
      case p_scope
        when 'public' then
          t.visibility = 'public'
          and not exists (select 1 from public.hidden_pages h where h.tournament_id = t.id)
        else
          t.owner_id = auth.uid()
          or exists (
            select 1 from public.tournament_teams tt
            where tt.tournament_id = t.id and public.is_team_manager(tt.team_id)
          )
      end
      and (
        p_status is null
        or (p_status = 'upcoming' and t.status = 'draft')
        or (p_status = 'live' and t.status = 'live')
        or (p_status = 'finished' and t.status = 'completed')
      )
      and (
        v_search is null
        or t.name ilike '%' || v_search || '%'
        or t.ground ilike '%' || v_search || '%'
        or t.organizer_name ilike '%' || v_search || '%'
      )
  ) l
  -- "Load more": everything after the last row shown.
  where p_after_at is null or (l.sort_at, l.id) < (p_after_at, p_after_id)
  order by l.sort_at desc, l.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

revoke all on function public.list_tournaments(text, text, text, boolean, timestamptz, uuid, int) from public;
grant execute on function public.list_tournaments(text, text, text, boolean, timestamptz, uuid, int)
  to anon, authenticated;
