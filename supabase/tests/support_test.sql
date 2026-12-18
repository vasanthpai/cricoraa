-- Asking for help, and support fixing a match. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'other@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, toss, scorer_id, scorer_device_id, scorer_lock_expires_at) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live', 'private',
   '{"winner":"home","choice":"bat"}', '00000000-0000-0000-0000-0000000000b2',
   '40000000-0000-0000-0000-00000000000b', now() + interval '5 minutes');

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.take(device text, force boolean default false) returns jsonb language sql as $$
  select public.take_scorer_lock('30000000-0000-0000-0000-000000000001',
    ('40000000-0000-0000-0000-00000000000' || device)::uuid, force);
$$;
create function pg_temp.submit(next_seq int) returns int language sql as $$
  select public.submit_match_events('30000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-00000000000a', next_seq,
    jsonb_build_array(jsonb_build_object('seq', next_seq, 'clientId', gen_random_uuid(), 'event', '{"type":"undo"}'::jsonb)),
    '{"innings":[]}', null);
$$;
create function pg_temp.ask() returns timestamptz language sql as $$
  select public.ask_for_help('30000000-0000-0000-0000-000000000001', 'Ball 2 was a six');
$$;
create function pg_temp.start(reason text) returns void language sql as $$
  select public.admin_start_fix('30000000-0000-0000-0000-000000000001', reason);
$$;

-- ─── Nobody asked ────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('a1');
select is((select count(*)::int from public.matches where id = '30000000-0000-0000-0000-000000000001'), 0,
  'an admin can''t read a private match');
select throws_ok($$ select pg_temp.start('Just because') $$, '42501', null, 'nor start a fix');
select throws_ok($$ select pg_temp.take('a') $$, '42501', null, 'nor take the lock');
select throws_ok($$ select public.change_toss('30000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-00000000000a', '{"winner":"away","choice":"bowl"}') $$, '42501', null, 'nor change the toss');
select throws_ok('select pg_temp.ask()', '42501', null, 'nor ask for help on the organizer''s behalf');
select pg_temp.be('c3');
select throws_ok('select pg_temp.ask()', '42501', null, 'nor can anyone else');

-- ─── The organizer asks ──────────────────────────────────────────────────────
select pg_temp.be('b2');
select throws_ok($$ select public.ask_for_help('30000000-0000-0000-0000-000000000001', ' ') $$, '22023', null, 'with a message');
select ok(pg_temp.ask() between now() + interval '23 hours' and now() + interval '25 hours', 'open for 24 hours');
select is((select note from public.support_requests where match_id = '30000000-0000-0000-0000-000000000001'),
  'Ball 2 was a six', 'the organizer sees the request');
select throws_ok($$ update public.support_requests set until = now() + interval '1 year' $$, '42501', null, 'it can''t be stretched');
select throws_ok($$ select pg_temp.start('I am the organizer') $$, '42501', null, 'the organizer isn''t support');
select pg_temp.be('c3');
select is((select count(*)::int from public.support_requests), 0, 'others don''t see the request');
select throws_ok($$ select pg_temp.start('Let me in') $$, '42501', null, 'and can''t use it');
set local role anon;
select is((select count(*)::int from public.support_requests), 0, 'nor do visitors');

-- ─── Support comes in ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('a1');
select is((select count(*)::int from public.matches where id = '30000000-0000-0000-0000-000000000001'), 1,
  'now the admin can read the match');
select is(public.admin_match('30000000-0000-0000-0000-000000000001') -> 'teams', '["Lions","Tigers"]'::jsonb, 'with its teams');
select ok(public.admin_health() -> 'help' @> '[{"matchId":"30000000-0000-0000-0000-000000000001"}]', 'health lists the request');
select throws_ok($$ select pg_temp.take('a') $$, '42501', null, 'but not score it without a reason');
select throws_ok($$ select pg_temp.start('') $$, '22023', null, 'which can''t be empty');
select lives_ok($$ select pg_temp.start('Over 1, ball 2 was a six') $$, 'with a reason');
select is(public.admin_match('30000000-0000-0000-0000-000000000001') ->> 'fixing', 'Over 1, ball 2 was a six', 'the admin may fix');
select is(pg_temp.take('a') ->> 'holder', 'scorer', 'one phone at a time: the scorer''s phone has it');
select is(pg_temp.take('a', true) ->> 'granted', 'true', 'support takes over on purpose');
select is((select count(*)::int from public.support_fixes), 0, 'nothing changed, so nothing is shown');
set local role service_role;
select is(pg_temp.submit(0), 0, 'support''s entry is saved');
set local role authenticated;
select public.change_toss('30000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-00000000000a', '{"winner":"away","choice":"bowl"}');
select is((select by_support from public.match_changes where match_id = '30000000-0000-0000-0000-000000000001'), true,
  'a toss changed by support says so');

-- ─── Everyone sees it ────────────────────────────────────────────────────────
select pg_temp.be('b2');
select is((select row(reason, fixes)::text from public.support_fixes), '("Over 1, ball 2 was a six",2)', 'the organizer sees the reason');
select is(pg_temp.take('b') ->> 'holder', 'support', 'and that support has the match');
select throws_ok('select admin_id from public.support_fixes', '42501', null, 'not which account it was');
reset role;
update public.matches set visibility = 'public' where id = '30000000-0000-0000-0000-000000000001';
set local role anon;
select is((select count(*)::int from public.support_fixes), 1, 'visitors of a public match see it too');
reset role;
update public.matches set visibility = 'private' where id = '30000000-0000-0000-0000-000000000001';

-- ─── The end ─────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('c3');
select throws_ok($$ select public.stop_help('30000000-0000-0000-0000-000000000001') $$, '42501', null, 'others can''t end it');
select pg_temp.be('b2');
select public.stop_help('30000000-0000-0000-0000-000000000001');
select is(pg_temp.take('b') ->> 'granted', 'true', 'the scorer has the match back at once');
select pg_temp.be('a1');
select is((select count(*)::int from public.matches where id = '30000000-0000-0000-0000-000000000001'), 0,
  'the admin can''t read it any more');
select throws_ok($$ select pg_temp.take('a', true) $$, '42501', null, 'nor score it');

-- Time running out closes it too, also for a phone that still holds the lock.
select pg_temp.be('b2');
select pg_temp.ask();
select pg_temp.be('a1');
select pg_temp.start('Once more');
select pg_temp.take('a', true);
reset role;
update public.support_requests set until = now() - interval '1 second';
set local role service_role;
select throws_ok('select pg_temp.submit(1)', '42501', null, 'nothing is saved after the 24 hours');
set local role authenticated;
select is((select count(*)::int from public.matches where id = '30000000-0000-0000-0000-000000000001'), 0, 'nor read');
select pg_temp.be('b2');
select is(pg_temp.take('b') ->> 'granted', 'true', 'and the lock left behind stops nobody');

select * from finish();
rollback;
