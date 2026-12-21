-- Admin panel PR 5: an admin takes a public tournament or match off the public pages, with a
-- reason, and can put it back. Nothing is deleted, and its own people still see it (ADR 0021).

-- Its own table, not columns: an organizer may update every column of their tournament, so a
-- column could be cleared by the person whose page was hidden.
create table public.hidden_pages (
  id bigint generated always as identity primary key,
  tournament_id uuid unique references public.tournaments (id) on delete cascade,
  match_id uuid unique references public.matches (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 200),
  hidden_at timestamptz not null default now(),
  check (num_nonnulls(tournament_id, match_id) = 1)
);
alter table public.hidden_pages enable row level security;

-- ─── Reading ─────────────────────────────────────────────────────────────────
-- Every table, the link previews and Realtime follow these two. A hidden tournament hides its
-- matches too: their pages name it.
create or replace function public.can_read_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id
      and (
        (m.visibility = 'public' and not exists (
          select 1 from public.hidden_pages h
          where h.match_id = m.id or h.tournament_id = m.tournament_id
        ))
        or m.created_by = auth.uid() or m.assigned_scorer_id = auth.uid()
        or public.help_is_open(m.id)
      )
  );
$$;

create or replace function public.can_read_tournament(p_tournament_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id
      and (
        (t.visibility = 'public' and not exists (
          select 1 from public.hidden_pages h where h.tournament_id = t.id
        ))
        or t.owner_id = auth.uid()
        or exists (
          select 1 from public.tournament_teams tt
          where tt.tournament_id = t.id and public.is_team_manager(tt.team_id)
        )
        or exists (
          select 1 from public.matches m
          where m.tournament_id = t.id
            and (m.assigned_scorer_id = auth.uid() or public.help_is_open(m.id))
        )
      )
  );
$$;

-- Whoever can still open the page is told that it is hidden, and why. Never by which admin.
revoke all on public.hidden_pages from public, anon, authenticated;
grant select (tournament_id, match_id, reason, hidden_at) on public.hidden_pages
  to anon, authenticated;
create policy "hidden_pages: read" on public.hidden_pages
  for select using (
    public.can_read_match(match_id) or public.can_read_tournament(tournament_id)
  );

-- ─── What admins did ─────────────────────────────────────────────────────────
alter table public.admin_actions add column tournament_id uuid;
alter table public.admin_actions add column reason text;
create index admin_actions_tournament_idx on public.admin_actions (tournament_id);
alter table public.admin_actions drop constraint admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('rebuildScore', 'freeLock', 'startFix', 'hidePage', 'showPage'));

-- ─── The panel ───────────────────────────────────────────────────────────────
-- One page, found by the key in its link: a match id, or a tournament's id or short name. A
-- private page gives no name.
create function public.admin_page(p_kind text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
  v_name text;
  v_public boolean;
  v_path text;
  v_tournament uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  if p_kind = 'match' then
    select m.id, h.name || ' v ' || a.name, m.visibility = 'public', '/m/' || m.id, m.tournament_id
      into v_id, v_name, v_public, v_path, v_tournament
      from public.matches m
      join public.teams h on h.id = m.home_team_id
      join public.teams a on a.id = m.away_team_id
     where m.id::text = lower(p_key);
  elsif p_kind = 'tournament' then
    select t.id, t.name, t.visibility = 'public', '/t/' || t.slug
      into v_id, v_name, v_public, v_path
      from public.tournaments t where t.id::text = lower(p_key) or t.slug = lower(p_key);
  else
    raise exception 'Unknown kind of page' using errcode = '22023';
  end if;
  if v_id is null then return null; end if;

  return jsonb_build_object(
    'kind', p_kind,
    'id', v_id,
    'public', v_public,
    'name', case when v_public then v_name end,
    'path', case when v_public then v_path end,
    'hidden', (
      select jsonb_build_object('reason', reason, 'at', hidden_at) from public.hidden_pages
       where case p_kind when 'match' then match_id else tournament_id end = v_id
    ),
    -- Hidden because its tournament is.
    'tournamentHidden', exists (
      select 1 from public.hidden_pages where tournament_id = v_tournament
    ),
    'actions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', action, 'reason', reason, 'at', created_at,
        'mine', admin_id is not distinct from auth.uid()) order by id desc), '[]'::jsonb)
        from public.admin_actions
       where action in ('hidePage', 'showPage')
         and case p_kind when 'match' then match_id else tournament_id end = v_id
    )
  );
end;
$$;

-- Everything hidden now, newest first, so nothing is forgotten.
create function public.admin_hidden_pages() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', case when match_id is null then 'tournament' else 'match' end,
      'id', coalesce(match_id, tournament_id),
      'name', public.admin_page(
        case when match_id is null then 'tournament' else 'match' end,
        coalesce(match_id, tournament_id)::text) -> 'name',
      'reason', reason, 'at', hidden_at) order by hidden_at desc, id desc), '[]'::jsonb)
      from (select * from public.hidden_pages order by hidden_at desc, id desc limit 50) h
  );
end;
$$;

create function public.admin_hide_page(p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_page jsonb := public.admin_page(p_kind, p_id::text);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_page is null then
    raise exception 'Page not found' using errcode = 'P0002';
  end if;
  if char_length(v_reason) not between 3 and 200 then
    raise exception 'Give a reason, in up to 200 characters' using errcode = '22023';
  end if;
  if v_page ->> 'public' = 'false' then
    raise exception 'This page is private already' using errcode = '22023';
  end if;
  if v_page -> 'hidden' <> 'null'::jsonb then
    raise exception 'This page is hidden already' using errcode = '22023';
  end if;
  insert into public.hidden_pages (match_id, tournament_id, reason)
  values (case p_kind when 'match' then p_id end, case p_kind when 'tournament' then p_id end, v_reason);
  insert into public.admin_actions (admin_id, action, match_id, tournament_id, reason)
  values (auth.uid(), 'hidePage', case p_kind when 'match' then p_id end,
          case p_kind when 'tournament' then p_id end, v_reason);
end;
$$;

create function public.admin_show_page(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  delete from public.hidden_pages
   where case p_kind when 'match' then match_id when 'tournament' then tournament_id end = p_id;
  if not found then return; end if;
  insert into public.admin_actions (admin_id, action, match_id, tournament_id)
  values (auth.uid(), 'showPage', case p_kind when 'match' then p_id end,
          case p_kind when 'tournament' then p_id end);
end;
$$;

revoke execute on function public.admin_page(text, text), public.admin_hidden_pages(),
  public.admin_hide_page(text, uuid, text), public.admin_show_page(text, uuid) from public, anon;
grant execute on function public.admin_page(text, text), public.admin_hidden_pages(),
  public.admin_hide_page(text, uuid, text), public.admin_show_page(text, uuid) to authenticated;
