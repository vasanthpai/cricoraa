-- Admin panel v1, part 4 (docs/plans/admin-panel.md, ADR 0021): support fixes a match only when
-- its organizer or scorer asks, always with a reason, and everyone who can see the match sees it.

-- ─── Asking for help ─────────────────────────────────────────────────────────
-- Not columns on `matches`: those are public, and the note is for support only.
create table public.support_requests (
  match_id uuid primary key references public.matches (id) on delete cascade,
  note text not null check (char_length(note) between 3 and 300),
  asked_by uuid references auth.users (id) on delete set null default auth.uid(),
  asked_at timestamptz not null default now(),
  until timestamptz not null default now() + interval '24 hours'
);
create index support_requests_until_idx on public.support_requests (until);
create index support_requests_asked_by_idx on public.support_requests (asked_by);
alter table public.support_requests enable row level security;

-- One row each time an admin starts fixing a match. `fixes` counts what they saved: from the
-- first one on, the row is public with the match.
create table public.support_fixes (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 200),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  fixes int not null default 0,
  fixed_at timestamptz
);
create index support_fixes_match_idx on public.support_fixes (match_id);
create index support_fixes_admin_idx on public.support_fixes (admin_id);
alter table public.support_fixes enable row level security;

-- Whether this user may change this match as support now: an admin, asked in, who gave a reason.
create function public.supports_match(p_match_id uuid, p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins a
      join public.support_fixes f
        on f.admin_id = a.user_id and f.match_id = p_match_id and f.finished_at is null
      join public.support_requests r on r.match_id = f.match_id and r.until > now()
     where a.user_id = p_user_id
  );
$$;
revoke execute on function public.supports_match(uuid, uuid) from public, anon, authenticated;
grant execute on function public.supports_match(uuid, uuid) to service_role;

-- Whether the caller is an admin who was asked in: enough to look, not to change.
create function public.help_is_open(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin() and exists (
    select 1 from public.support_requests where match_id = p_match_id and until > now()
  );
$$;
-- Used inside can_read_match, which signed-out visitors run too; that function runs as its owner.
revoke execute on function public.help_is_open(uuid) from public, anon;
grant execute on function public.help_is_open(uuid) to authenticated;

-- ─── Reading ─────────────────────────────────────────────────────────────────
-- `scorer_id` no longer opens a match: only the creator, the assigned scorer or support can hold
-- it, and support must not keep reading a private match after the help ends.
create or replace function public.can_read_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id
      and (
        m.visibility = 'public' or m.created_by = auth.uid() or m.assigned_scorer_id = auth.uid()
        or public.help_is_open(m.id)
      )
  );
$$;

-- Support needs the tournament's squads, as the assigned scorer does.
create or replace function public.can_read_tournament(p_tournament_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id
      and (
        t.visibility = 'public' or t.owner_id = auth.uid()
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

revoke all on public.support_requests, public.support_fixes from public, anon, authenticated;
-- Visitors may ask (the match page reads it with the match) but have no policy: they get nothing.
grant select (match_id, note, until) on public.support_requests to anon, authenticated;
create policy "support_requests: read" on public.support_requests
  for select to authenticated using (
    public.help_is_open(match_id) or exists (
      select 1 from public.matches m
       where m.id = match_id and (m.created_by = auth.uid() or m.assigned_scorer_id = auth.uid())
    )
  );
grant select (id, match_id, reason, fixes, fixed_at) on public.support_fixes to anon, authenticated;
create policy "support_fixes: read once something was fixed" on public.support_fixes
  for select using (fixes > 0 and public.can_read_match(match_id));

-- ─── Opening and closing ─────────────────────────────────────────────────────
create function public.ask_for_help(p_match_id uuid, p_note text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
begin
  if not exists (
    select 1 from public.matches
     where id = p_match_id and (created_by = auth.uid() or assigned_scorer_id = auth.uid())
  ) then
    raise exception 'Only the organizer or this match''s scorer can ask for help'
      using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Say what went wrong, in up to 300 characters' using errcode = '22023';
  end if;
  insert into public.support_requests as r (match_id, note) values (p_match_id, btrim(p_note))
  on conflict (match_id) do update
     set note = excluded.note, asked_by = excluded.asked_by, asked_at = excluded.asked_at,
         until = excluded.until
  returning until into v_until;
  return v_until;
end;
$$;

-- Ends the help and gives the match back: the next phone of the scorer may score at once.
create function public.close_help(p_match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set scorer_id = null, scorer_device_id = null, scorer_lock_expires_at = null
   where id = p_match_id and scorer_id <> created_by
     and scorer_id is distinct from assigned_scorer_id;
  update public.support_requests set until = now() where match_id = p_match_id and until > now();
  update public.support_fixes set finished_at = now()
   where match_id = p_match_id and finished_at is null;
end;
$$;

create function public.stop_help(p_match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.matches
     where id = p_match_id and (created_by = auth.uid() or assigned_scorer_id = auth.uid())
  ) then
    raise exception 'Only the organizer or this match''s scorer can end the help'
      using errcode = '42501';
  end if;
  perform public.close_help(p_match_id);
end;
$$;

-- What admins did, now also starting a fix.
alter table public.admin_actions drop constraint admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('rebuildScore', 'freeLock', 'startFix'));

create function public.admin_start_fix(p_match_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  if not public.help_is_open(p_match_id) then
    raise exception 'Nobody asked for help with this match' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 200 then
    raise exception 'Give a reason, in up to 200 characters' using errcode = '22023';
  end if;
  update public.support_fixes set finished_at = now()
   where match_id = p_match_id and admin_id = auth.uid() and finished_at is null;
  insert into public.support_fixes (match_id, admin_id, reason)
  values (p_match_id, auth.uid(), btrim(p_reason));
  insert into public.admin_actions (admin_id, action, match_id)
  values (auth.uid(), 'startFix', p_match_id);
end;
$$;

create function public.admin_finish_fix(p_match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  perform public.close_help(p_match_id);
end;
$$;

revoke execute on function public.ask_for_help(uuid, text), public.close_help(uuid),
  public.stop_help(uuid), public.admin_start_fix(uuid, text), public.admin_finish_fix(uuid)
  from public, anon, authenticated;
grant execute on function public.ask_for_help(uuid, text), public.stop_help(uuid),
  public.admin_start_fix(uuid, text), public.admin_finish_fix(uuid) to authenticated;

-- ─── Every fix is counted, so it can't stay hidden ───────────────────────────
create function public.count_support_fix(p_match_id uuid, p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.support_fixes set fixes = fixes + 1, fixed_at = now()
   where match_id = p_match_id and admin_id = p_user_id and finished_at is null;
$$;
revoke execute on function public.count_support_fix(uuid, uuid) from public, anon, authenticated;
grant execute on function public.count_support_fix(uuid, uuid) to service_role;

-- A toss or an XI corrected by support says so.
alter table public.match_changes add column by_support boolean not null default false;
grant select (by_support) on public.match_changes to anon, authenticated;
create function public.mark_support_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.by_support := not exists (
    select 1 from public.matches
     where id = new.match_id and (created_by = auth.uid() or assigned_scorer_id = auth.uid())
  );
  if new.by_support then perform public.count_support_fix(new.match_id, auth.uid()); end if;
  return new;
end;
$$;
revoke execute on function public.mark_support_change() from public, anon, authenticated;
create trigger match_changes_by_support before insert on public.match_changes
  for each row execute function public.mark_support_change();

-- ─── Support scores like a scorer ────────────────────────────────────────────
-- From 20261221000000_fixture_scorers.sql; support may take the lock, and the answer says who
-- holds it.
create or replace function public.take_scorer_lock(
  p_match_id uuid,
  p_device_id uuid,
  p_force boolean default false
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_until timestamptz := now() + interval '10 minutes';
begin
  if auth.uid() is null then
    raise exception 'Sign in to score this match' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_match.created_by <> auth.uid() and v_match.assigned_scorer_id is distinct from auth.uid()
     and not public.supports_match(p_match_id, auth.uid()) then
    raise exception 'Only the person who created this match, or its scorer, can score it'
      using errcode = '42501';
  end if;
  if v_match.scorer_device_id is not null
     and v_match.scorer_device_id <> p_device_id
     and not p_force
     -- Support whose time ran out without giving the match back doesn't hold it.
     and (
       v_match.scorer_id = v_match.created_by
       or v_match.scorer_id is not distinct from v_match.assigned_scorer_id
       or public.supports_match(p_match_id, v_match.scorer_id)
     ) then
    return jsonb_build_object(
      'granted', false,
      'holder', case
        when v_match.scorer_id = auth.uid() then 'you'
        when v_match.scorer_id = v_match.created_by
          or v_match.scorer_id is not distinct from v_match.assigned_scorer_id then 'scorer'
        else 'support'
      end,
      'lastSeenAt', v_match.scorer_lock_expires_at - interval '10 minutes'
    );
  end if;
  update public.matches
     set scorer_id = auth.uid(), scorer_device_id = p_device_id, scorer_lock_expires_at = v_until
   where id = p_match_id;
  return jsonb_build_object('granted', true, 'expiresAt', v_until);
end;
$$;

create or replace function public.release_scorer_lock(p_match_id uuid, p_device_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set scorer_device_id = null, scorer_lock_expires_at = null
   where id = p_match_id and scorer_device_id = p_device_id
     and (created_by = auth.uid() or assigned_scorer_id = auth.uid()
       or public.supports_match(id, auth.uid()));
  return found;
end;
$$;

-- From 20261213000000_results_without_play.sql; support needs an open request and a reason,
-- and what they save is counted.
create or replace function public.submit_match_events(
  p_match_id uuid,
  p_user_id uuid,
  p_device_id uuid,
  p_next_seq int,
  p_events jsonb,
  p_state jsonb,
  p_result jsonb default null
)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_next int;
  v_last int;
  v_support boolean;
  v_result jsonb := nullif(p_result, 'null'::jsonb);
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_match.scorer_id is distinct from p_user_id
     or v_match.scorer_device_id is distinct from p_device_id
     or v_match.scorer_lock_expires_at is null
     or v_match.scorer_lock_expires_at <= now() then
    raise exception 'This phone does not hold the scorer lock' using errcode = '42501';
  end if;

  v_support := p_user_id <> v_match.created_by
    and p_user_id is distinct from v_match.assigned_scorer_id;
  if v_support and not public.supports_match(p_match_id, p_user_id) then
    raise exception 'The help with this match has ended' using errcode = '42501';
  end if;

  select coalesce(max(seq) + 1, 0) into v_next from public.match_events where match_id = p_match_id;
  if v_next <> p_next_seq then
    raise exception 'Expected seq %, got %', v_next, p_next_seq
      using errcode = 'CR409', detail = v_next::text;
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 then
    raise exception 'No events to submit' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) with ordinality as e(value, n)
     where (e.value ->> 'seq')::int <> p_next_seq + e.n - 1
  ) then
    raise exception 'Events must have consecutive seq numbers from %', p_next_seq
      using errcode = '22023';
  end if;

  insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
  select p_match_id, (e.value ->> 'seq')::int, (e.value ->> 'clientId')::uuid,
         e.value -> 'event' ->> 'type', e.value -> 'event', p_user_id
    from jsonb_array_elements(p_events) as e(value);
  v_last := p_next_seq + jsonb_array_length(p_events) - 1;

  insert into public.match_snapshots (match_id, state, last_seq, result, updated_at)
  values (p_match_id, p_state, v_last, v_result, now())
  on conflict (match_id) do update
     set state = excluded.state, last_seq = excluded.last_seq,
         result = excluded.result, updated_at = excluded.updated_at;

  update public.matches
     set scorer_lock_expires_at = now() + interval '10 minutes',
         status = case
           when v_result is not null then 'completed'
           when v_match.tournament_id is not null and v_match.toss is null then 'scheduled'
           else 'live'
         end
   where id = p_match_id;
  if v_support then perform public.count_support_fix(p_match_id, p_user_id); end if;
  return v_last;
end;
$$;

-- From 20261223000000_fix_toss_and_xi.sql; support may too.
create or replace function public.match_to_fix(p_match_id uuid, p_device_id uuid) returns public.matches
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found or auth.uid() is null or (
    v_match.created_by <> auth.uid() and v_match.assigned_scorer_id is distinct from auth.uid()
    and not public.supports_match(p_match_id, auth.uid())
  ) then
    raise exception 'Only the organizer or this match''s scorer can change it'
      using errcode = '42501';
  end if;
  if v_match.toss is null then
    raise exception 'This match hasn''t had its toss yet' using errcode = '22023';
  end if;
  if v_match.status <> 'completed' and v_match.scorer_device_id is distinct from p_device_id
     and v_match.scorer_device_id is not null
  then
    raise exception 'Another phone is scoring this match. Change it there, or take over scoring first'
      using errcode = '22023';
  end if;
  return v_match;
end;
$$;

-- ─── What the admin sees ─────────────────────────────────────────────────────
-- From 20261224000000_admin_health_and_matches.sql; with the open requests for help.
create or replace function public.admin_health() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_migration text;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  delete from public.sync_refusals where last_at < now() - interval '30 days';
  delete from public.support_requests where until < now() - interval '30 days';
  -- The Supabase CLI's own table.
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    select max(version) into v_migration from supabase_migrations.schema_migrations;
  end if;

  with logs as (
    select m.id, m.status, e.seq, e.created_at as at, s.last_seq
      from public.matches m
      cross join lateral (
        select seq, created_at from public.match_events
         where match_id = m.id order by seq desc limit 1
      ) e
      left join public.match_snapshots s on s.match_id = m.id
  ), quiet as (
    select id, at from logs where status = 'live' and at < now() - interval '30 minutes'
  ), behind as (
    select id, at from logs where last_seq is distinct from seq
  ), refused as (
    select r.*, l.at is not null and l.at > r.last_at as continued
      from public.sync_refusals r left join logs l on l.id = r.match_id
     where r.last_at >= now() - interval '24 hours'
  )
  select jsonb_build_object(
    'checkedAt', now(),
    -- The lists hold the newest; the counts are complete.
    'counts', jsonb_build_object(
      'help', (select count(*) from public.support_requests where until > now()),
      'quiet', (select count(*) from quiet where at >= now() - interval '24 hours'),
      'behind', (select count(*) from behind),
      'stuck', (select count(*) from refused where not continued and reason <> 'lockHeld')
    ),
    -- Quiet for a day or more is a match nobody finished, not one to look at now.
    -- Open requests, the one waiting longest first.
    'help', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'matchId', match_id, 'note', note, 'askedAt', asked_at, 'until', until) order by asked_at),
        '[]'::jsonb)
        from (
          select * from public.support_requests where until > now() order by asked_at limit 10
        ) h
    ),
    'quiet', (
      select coalesce(jsonb_agg(jsonb_build_object('matchId', id, 'lastBallAt', at) order by at desc), '[]'::jsonb)
        from (select * from quiet where at >= now() - interval '24 hours' order by at desc limit 10) q
    ),
    'unfinished', (select count(*) from quiet where at < now() - interval '24 hours'),
    'refused', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'matchId', match_id, 'reason', reason, 'seq', seq, 'times', times, 'lastAt', last_at,
        'continued', continued) order by continued, last_at desc), '[]'::jsonb)
        from (select * from refused order by continued, last_at desc limit 10) r
    ),
    'behind', (
      select coalesce(jsonb_agg(jsonb_build_object('matchId', id, 'lastBallAt', at) order by at desc), '[]'::jsonb)
        from (select * from behind order by at desc limit 10) b
    ),
    'databaseBytes', pg_database_size(current_database()),
    'migration', v_migration
  ) into v_result;
  return v_result;
end;
$$;

-- The same; a match whose people asked for help also shows its teams.
create or replace function public.admin_match(p_match_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_help boolean;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id;
  if not found then return null; end if;
  v_help := public.help_is_open(p_match_id);
  return jsonb_build_object(
    'matchId', v_match.id,
    'status', v_match.status,
    'visibility', v_match.visibility,
    'createdAt', v_match.created_at,
    'teams', case when v_match.visibility = 'public' or v_help then (
      select jsonb_build_array(h.name, a.name) from public.teams h, public.teams a
       where h.id = v_match.home_team_id and a.id = v_match.away_team_id
    ) end,
    'events', (select count(*) from public.match_events where match_id = p_match_id),
    'lastBallAt', (
      select created_at from public.match_events where match_id = p_match_id
       order by seq desc limit 1
    ),
    'lock', case when v_match.scorer_device_id is not null then
      jsonb_build_object('until', v_match.scorer_lock_expires_at) end,
    'inTournament', v_match.tournament_id is not null,
    'help', case when v_help then (
      select jsonb_build_object('note', note, 'askedAt', asked_at, 'until', until)
        from public.support_requests where match_id = p_match_id
    ) end,
    -- The reason this admin gave, while they may still change the match.
    'fixing', case when public.supports_match(p_match_id, auth.uid()) then (
      select reason from public.support_fixes
       where match_id = p_match_id and admin_id = auth.uid() and finished_at is null
       order by id desc limit 1
    ) end,
    'refused', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'reason', reason, 'seq', seq, 'times', times, 'lastAt', last_at) order by last_at desc), '[]'::jsonb)
        from public.sync_refusals
       where match_id = p_match_id and last_at >= now() - interval '30 days'
    ),
    'actions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', action, 'at', created_at, 'mine', admin_id is not distinct from auth.uid())
        order by id desc), '[]'::jsonb)
        from public.admin_actions where match_id = p_match_id
    )
  );
end;
$$;
