-- The Matches page list: what each person sees, filters, search and "Load more".
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'player@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'stranger@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, short_name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', 'LIO', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', 'TIG', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000003', 'Eagles', null, '00000000-0000-0000-0000-0000000000d4');
insert into public.players (id, name, owner_id, profile_id) values
  ('20000000-0000-0000-0000-000000000001', 'Ravi Kumar', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000c3');

-- 1 live public T5, 2 finished public T10, 3 private (Lions v Tigers), 4 hidden public,
-- 5 a quick match before its toss (still being set up), 6 Eagles v Tigers, finished T5.
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, toss, created_at)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 5, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000b2', 'live', 'public', '{}', '2099-12-20 10:00+00'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 10, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000b2', 'completed', 'public', '{}', '2099-12-21 10:00+00'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 5, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000b2', 'live', 'private', '{}', '2099-12-22 10:00+00'),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 5, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000b2', 'live', 'public', '{}', '2099-12-23 10:00+00'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 5, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000b2', 'scheduled', 'public', null, '2099-12-24 10:00+00'),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002',
   '{"oversPerInnings": 5, "ballsPerOver": 6}', '00000000-0000-0000-0000-0000000000d4', 'completed', 'public', '{}', '2099-12-25 10:00+00');
insert into public.match_players (match_id, team_id, player_id) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');
insert into public.match_snapshots (match_id, state, last_seq) values
  ('30000000-0000-0000-0000-000000000002',
   '{"innings": [{"battingSide": "home", "runs": 88, "wickets": 3, "legalBalls": 60, "batters": {"x": {}}}],
     "result": {"kind": "win", "winner": "home"}}', 10);

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
-- Test rows are dated 2099 so they sort first among any rows already there.
-- The last digit of each listed match, in order: '6,2,1'.
create function pg_temp.ids(p_scope text default 'public', p_status text default null,
  p_overs int default null, p_search text default null, p_oldest boolean default false,
  p_after_at timestamptz default null, p_after_id uuid default null, p_limit int default 20)
returns text language sql as $$
  select coalesce(string_agg(right(id::text, 1), ',' order by n), '')
  from (
    select id, row_number() over () n
    from public.list_matches(p_scope, p_status, p_overs, p_search, p_oldest, p_after_at, p_after_id, p_limit)
  ) l
  -- Only this test's rows: a local database may hold others.
  where id::text like '30000000-%';
$$;

select pg_temp.be('a1');
select lives_ok($$ select public.admin_hide_page('match', '30000000-0000-0000-0000-000000000004', 'Shows a phone number') $$, 'match 4 is hidden');

-- ─── Visitors ────────────────────────────────────────────────────────────────
set local role anon;
-- A visitor has no account: no claims left over from the admin above.
select set_config('request.jwt.claims', '', true);
select is(pg_temp.ids(), '6,2,1', 'a visitor sees public matches, newest first: not private, hidden or unset ones');
-- Oldest first starts from 2099, after any older rows a local database holds.
select is(pg_temp.ids(p_oldest => true, p_after_at => '2099-01-01', p_after_id => '00000000-0000-0000-0000-000000000000'),
  '1,2,6', 'or oldest first');
select is(pg_temp.ids(p_status => 'live'), '1', 'live only');
select is(pg_temp.ids(p_status => 'finished'), '6,2', 'finished only');
select is(pg_temp.ids(p_overs => 10), '2', 'by overs');
select is(pg_temp.ids(p_search => 'eag'), '6', 'by team name');
select is(pg_temp.ids(p_search => 'TIG'), '6,2,1', 'by short name');
select is(pg_temp.ids(p_search => 'ravi'), '2', 'by a player in the XI');
select is(pg_temp.ids(p_search => '   '), '6,2,1', 'a blank search is no search');
select throws_ok($$ select pg_temp.ids('mine') $$, '42501', null, 'a visitor has no matches of their own');
select throws_ok($$ select pg_temp.ids(p_status => 'over') $$, '22023', null, 'an unknown status is refused');

-- ─── Load more ───────────────────────────────────────────────────────────────
select is(pg_temp.ids(p_limit => 2), '6,2', 'a page of two');
select is(pg_temp.ids(p_after_at => '2099-12-21 10:00+00', p_after_id => '30000000-0000-0000-0000-000000000002'),
  '1', 'then the rest after the last row shown');
select throws_ok($$ select pg_temp.ids(p_after_at => now()) $$, '22023', null, 'the last row needs its time and id');

-- ─── The summary ─────────────────────────────────────────────────────────────
select is(
  (select innings from public.list_matches(p_search => 'ravi')),
  '[{"battingSide": "home", "runs": 88, "wickets": 3, "legalBalls": 60}]'::jsonb,
  'each innings is only who batted, runs, wickets and balls');
select is((select result ->> 'kind' from public.list_matches(p_search => 'ravi')), 'win', 'with the result');
select is((select home ->> 'short_name' from public.list_matches(p_search => 'ravi')), 'LIO', 'and the teams');

-- ─── Signed in ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('b2');
select is(pg_temp.ids('mine'), '6,4,3,2,1', 'the owner: their own, private and hidden included, and their team''s');
select is(pg_temp.ids(), '6,2,1', 'all public is what visitors see, even for the owner');
select pg_temp.be('c3');
select is(pg_temp.ids('mine'), '2', 'a player: the matches they played in');

select * from finish();
rollback;
