-- Admin panel v1, part 3 (docs/plans/admin-panel.md, ADR 0021): what is going wrong (System
-- health), what is wrong with one match, and the two repairs that never touch a ball: writing the
-- snapshot again from the events, and freeing the scorer lock.

-- ─── Refused syncs ───────────────────────────────────────────────────────────
-- Written by submit-events, only for people who may score the match. One row per problem: a phone
-- that keeps trying adds to `times`. No ball and no person, and gone after 30 days.
create table public.sync_refusals (
  match_id uuid not null references public.matches (id) on delete cascade,
  reason text not null
    check (reason in ('rejected', 'outOfOrder', 'lockHeld', 'badRequest', 'serverError')),
  -- The event the phone was sending.
  seq int not null,
  times int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (match_id, reason, seq)
);
create index sync_refusals_last_at_idx on public.sync_refusals (last_at);
alter table public.sync_refusals enable row level security;
revoke all on public.sync_refusals from public, anon, authenticated;

create function public.record_sync_refusal(p_match_id uuid, p_reason text, p_seq int)
returns void
language sql security definer set search_path = '' as $$
  delete from public.sync_refusals where last_at < now() - interval '30 days';
  insert into public.sync_refusals as r (match_id, reason, seq) values (p_match_id, p_reason, p_seq)
  on conflict (match_id, reason, seq) do update set times = r.times + 1, last_at = now();
$$;
revoke execute on function public.record_sync_refusal(uuid, text, int) from public, anon, authenticated;
grant execute on function public.record_sync_refusal(uuid, text, int) to service_role;

-- ─── What admins did ─────────────────────────────────────────────────────────
-- Added to by the admin functions, never changed. `match_id` has no foreign key, so the record
-- outlives a deleted match.
create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('rebuildScore', 'freeLock')),
  match_id uuid,
  created_at timestamptz not null default now()
);
create index admin_actions_match_idx on public.admin_actions (match_id);
create index admin_actions_admin_idx on public.admin_actions (admin_id);
alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from public, anon, authenticated;
revoke update, delete, truncate on public.admin_actions from service_role;

-- ─── System health ───────────────────────────────────────────────────────────
create function public.admin_health() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_migration text;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  delete from public.sync_refusals where last_at < now() - interval '30 days';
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
      'quiet', (select count(*) from quiet where at >= now() - interval '24 hours'),
      'behind', (select count(*) from behind),
      'stuck', (select count(*) from refused where not continued and reason <> 'lockHeld')
    ),
    -- Quiet for a day or more is a match nobody finished, not one to look at now.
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
revoke execute on function public.admin_health() from public, anon;
grant execute on function public.admin_health() to authenticated;

-- ─── One match ───────────────────────────────────────────────────────────────
-- Technical details. The teams only when anyone could see them; the score never.
create function public.admin_match(p_match_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see this' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'matchId', v_match.id,
    'status', v_match.status,
    'visibility', v_match.visibility,
    'createdAt', v_match.created_at,
    'teams', case when v_match.visibility = 'public' then (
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
revoke execute on function public.admin_match(uuid) from public, anon;
grant execute on function public.admin_match(uuid) to authenticated;

-- ─── Repairs ─────────────────────────────────────────────────────────────────
-- True when a phone held the lock. The next phone to open scoring gets it.
create function public.admin_free_lock(p_match_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  update public.matches set scorer_device_id = null, scorer_lock_expires_at = null
   where id = p_match_id and scorer_device_id is not null;
  if not found then return false; end if;
  insert into public.admin_actions (admin_id, action, match_id)
  values (auth.uid(), 'freeLock', p_match_id);
  return true;
end;
$$;
revoke execute on function public.admin_free_lock(uuid) from public, anon;
grant execute on function public.admin_free_lock(uuid) to authenticated;

-- Called only by the `admin` edge function, which replayed the events up to p_last_seq. Writes the
-- snapshot and the status that follows from it, as submit_match_events does. The events and the
-- lock stay as they are.
create function public.admin_rebuild_score(
  p_match_id uuid,
  p_admin_id uuid,
  p_last_seq int,
  p_state jsonb,
  p_result jsonb default null
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_last public.match_events%rowtype;
  v_result jsonb := nullif(p_result, 'null'::jsonb);
begin
  if not exists (select 1 from public.platform_admins where user_id = p_admin_id) then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  select * into v_last from public.match_events
   where match_id = p_match_id order by seq desc limit 1;
  if v_last.seq is distinct from p_last_seq then
    raise exception 'A ball arrived in the meantime' using errcode = 'CR409';
  end if;

  -- The time of the last ball, not now: an old match wasn't played today.
  insert into public.match_snapshots (match_id, state, last_seq, result, updated_at)
  values (p_match_id, p_state, p_last_seq, v_result, v_last.created_at)
  on conflict (match_id) do update
     set state = excluded.state, last_seq = excluded.last_seq,
         result = excluded.result, updated_at = excluded.updated_at;
  update public.matches
     set status = case
           when v_result is not null then 'completed'
           when v_match.tournament_id is not null and v_match.toss is null then 'scheduled'
           else 'live'
         end
   where id = p_match_id;
  insert into public.admin_actions (admin_id, action, match_id)
  values (p_admin_id, 'rebuildScore', p_match_id);
end;
$$;
revoke execute on function public.admin_rebuild_score(uuid, uuid, int, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_rebuild_score(uuid, uuid, int, jsonb, jsonb) to service_role;
