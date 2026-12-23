-- System health, one match, and the admin repairs. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
-- 1 public and quiet; 2 private with balls just now; 3 left unfinished days ago; 4 snapshot behind.
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, scorer_id, scorer_device_id, scorer_lock_expires_at)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000001',
         '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live',
         case n when 2 then 'private' else 'public' end, '00000000-0000-0000-0000-0000000000b2',
         '40000000-0000-0000-0000-00000000000a', now() + interval '5 minutes'
    from generate_series(1, 4) n;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by, created_at)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, seq, gen_random_uuid(), 'ball', '{}',
         '00000000-0000-0000-0000-0000000000b2',
         now() - case n when 1 then interval '40 minutes' when 3 then interval '3 days' else interval '1 minute' end
    from generate_series(1, 4) n, generate_series(0, 2) seq;
insert into public.match_snapshots (match_id, state, last_seq)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '{"innings":[{"runs":77}]}',
         case n when 4 then 1 else 2 end from generate_series(1, 4) n;

-- ─── Who gets in ─────────────────────────────────────────────────────────────
create function pg_temp.refuses(who text) returns setof text language plpgsql as $$
begin
  return next throws_ok('select public.admin_health()', '42501', null, who || ': no health');
  return next throws_ok($q$ select public.admin_match('30000000-0000-0000-0000-000000000001') $q$, '42501', null, who || ': no match details');
  return next throws_ok($q$ select public.admin_free_lock('30000000-0000-0000-0000-000000000001') $q$, '42501', null, who || ': frees no lock');
  return next throws_ok($q$ select public.admin_rebuild_score('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 2, '{}') $q$, '42501', null, who || ': rebuilds nothing');
  return next throws_ok($q$ select public.record_sync_refusal('30000000-0000-0000-0000-000000000001', 'rejected', 3) $q$, '42501', null, who || ': records no refusal');
  return next throws_ok('select * from public.sync_refusals', '42501', null, who || ': reads no refusals');
  return next throws_ok('select * from public.admin_actions', '42501', null, who || ': reads no actions');
end;
$$;
set local role anon;
select pg_temp.refuses('signed out');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select pg_temp.refuses('the organizer');

-- ─── Refusals ────────────────────────────────────────────────────────────────
reset role;
insert into public.sync_refusals (match_id, reason, seq, last_at) values
  ('30000000-0000-0000-0000-000000000003', 'rejected', 9, now() - interval '31 days'),
  ('30000000-0000-0000-0000-000000000002', 'lockHeld', 1, now() - interval '2 hours');
set local role service_role;
select public.record_sync_refusal('30000000-0000-0000-0000-000000000001', 'rejected', 3);
select public.record_sync_refusal('30000000-0000-0000-0000-000000000001', 'rejected', 3);
reset role;
select is(
  (select times from public.sync_refusals where match_id = '30000000-0000-0000-0000-000000000001'), 2,
  'the same problem again adds to the count');
select is(
  (select count(*)::int from public.sync_refusals where match_id = '30000000-0000-0000-0000-000000000003'),
  0, 'refusals older than 30 days are removed');

-- ─── Health ──────────────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
create temporary table seen as select public.admin_health() as h;
create function pg_temp.lists(p_check text, p_match int) returns boolean language sql as $$
  select exists (
    select 1 from seen, jsonb_array_elements(h -> p_check) x
     where x ->> 'matchId' = '30000000-0000-0000-0000-00000000000' || p_match);
$$;
select ok(pg_temp.lists('quiet', 1), 'no ball for 40 minutes: quiet');
select ok(not pg_temp.lists('quiet', 2), 'a ball a minute ago: not quiet');
select ok(not pg_temp.lists('quiet', 3), 'three days: left unfinished, not quiet');
select ok((select (h -> 'counts' ->> 'quiet')::int >= 1 and (h -> 'counts' ->> 'behind')::int >= 1 from seen), 'both are counted');
select ok((select (h -> 'counts' ->> 'stuck')::int >= 1 from seen), 'so is the stuck one');
select ok((select (h ->> 'unfinished')::int >= 1 from seen), 'and counted as such');
select ok(pg_temp.lists('behind', 4), 'a snapshot that misses a ball is behind');
select ok(not pg_temp.lists('behind', 1), 'one that has every ball isn''t');
select is(
  (select x ->> 'continued' from seen, jsonb_array_elements(h -> 'refused') x
    where x ->> 'matchId' = '30000000-0000-0000-0000-000000000001'), 'false', 'still stuck');
select is(
  (select x ->> 'continued' from seen, jsonb_array_elements(h -> 'refused') x
    where x ->> 'matchId' = '30000000-0000-0000-0000-000000000002'), 'true',
  'balls have arrived since the refusal');
select ok((select (h ->> 'databaseBytes')::bigint > 0 and h ->> 'migration' is not null from seen),
  'the size and the last migration');
select ok((select h::text not like '%Lions%' and h::text not like '%example.com%' from seen),
  'health names nobody');

-- ─── One match ───────────────────────────────────────────────────────────────
select is(public.admin_match('30000000-0000-0000-0000-000000000001') -> 'teams', '["Lions","Tigers"]'::jsonb,
  'a public match shows its teams');
select ok(
  public.admin_match('30000000-0000-0000-0000-000000000002')::text not like '%Lions%'
    -- Look for the snapshot's own key: its score (77) can also turn up inside a timestamp.
    and public.admin_match('30000000-0000-0000-0000-000000000002')::text not like '%"runs"%',
  'a private match shows neither teams nor score');
select is(public.admin_match(gen_random_uuid()), null, 'no such match');

-- ─── Repairs ─────────────────────────────────────────────────────────────────
select is(public.admin_free_lock('30000000-0000-0000-0000-000000000001'), true, 'the lock is freed');
select is(public.admin_free_lock('30000000-0000-0000-0000-000000000001'), false, 'nothing left to free');

set local role service_role;
select throws_ok($$ select public.admin_rebuild_score('30000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-0000000000b2', 2, '{}') $$, '42501', null, 'rebuilding needs an admin');
select throws_ok($$ select public.admin_rebuild_score('30000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-0000000000a1', 1, '{}') $$, 'CR409', null, 'a ball that arrived meanwhile is never lost');
select public.admin_rebuild_score('30000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-0000000000a1', 2, '{"innings":[]}', '{"kind":"tie"}');
select throws_ok('delete from public.admin_actions', '42501', null, 'the record of actions can''t be removed');
reset role;
select is(
  (select row(s.last_seq, s.result ->> 'kind', m.status, s.updated_at = e.created_at)::text
     from public.match_snapshots s join public.matches m on m.id = s.match_id
     join public.match_events e on e.match_id = m.id and e.seq = 2
    where m.id = '30000000-0000-0000-0000-000000000004'),
  '(2,tie,completed,t)', 'the snapshot, the status and the time of the last ball');
select is((select count(*)::int from public.match_events where match_id = '30000000-0000-0000-0000-000000000004'),
  3, 'no ball is touched');
select is(
  (select array_agg(action order by id) from public.admin_actions
    where match_id in ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000004')),
  array['freeLock', 'rebuildScore'], 'both repairs are on record, once each');

select * from finish();
rollback;
