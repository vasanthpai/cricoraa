-- Platform admins and the admin overview. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');

-- Figures are compared before and after, so the test also runs on a database with data.
create temporary table seen (name text primary key, o jsonb);
grant all on seen to authenticated;

-- ─── Who gets in ─────────────────────────────────────────────────────────────
set local role anon;
select throws_ok('select public.is_platform_admin()', '42501', null, 'signed out: no question asked');
select throws_ok('select public.admin_overview(7)', '42501', null, 'signed out: no figures');
select throws_ok('select * from public.platform_admins', '42501', null, 'signed out: no list of admins');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Lions'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers');
select public.create_tournament('Cup', 'admin-cup', '{"playersPerSide":2}', '{"schemaVersion":1}', 'private');
select is(public.is_platform_admin(), false, 'an organizer is not an admin');
select throws_ok('select public.admin_overview(7)', '42501', null, 'an organizer gets no figures');
select throws_ok('select * from public.platform_admins', '42501', null, 'nor the list of admins');
select throws_ok(
  $$ insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000b2') $$,
  '42501', null, 'nobody makes themselves an admin'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(public.is_platform_admin(), true, 'an admin is one');
select throws_ok(
  $$ insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000b2') $$,
  '42501', null, 'an admin can''t add another through the app either'
);
select throws_ok('select public.admin_overview(0)', '22023', null, 'no empty period');
insert into seen select 'today', public.admin_overview(1);
insert into seen select 'week', public.admin_overview(7);

-- ─── What is counted ─────────────────────────────────────────────────────────
-- One match started now; one a week and a bit ago; a fixture with no ball; a walkover.
reset role;
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000001',
         '10000000-0000-0000-0000-000000000002', '{"oversPerInnings":97,"playersPerSide":2}',
         '00000000-0000-0000-0000-0000000000b2', case n when 1 then 'live' else 'scheduled' end
    from generate_series(1, 4) n;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by, created_at) values
  ('30000000-0000-0000-0000-000000000001', 0, gen_random_uuid(), 'inningsStart', '{}', '00000000-0000-0000-0000-0000000000b2', now()),
  ('30000000-0000-0000-0000-000000000001', 1, gen_random_uuid(), 'ball', '{}', '00000000-0000-0000-0000-0000000000b2', now()),
  ('30000000-0000-0000-0000-000000000001', 2, gen_random_uuid(), 'ball', '{}', '00000000-0000-0000-0000-0000000000b2', now()),
  ('30000000-0000-0000-0000-000000000002', 0, gen_random_uuid(), 'inningsStart', '{}', '00000000-0000-0000-0000-0000000000b2', now() - interval '8 days'),
  ('30000000-0000-0000-0000-000000000004', 0, gen_random_uuid(), 'matchAwarded', '{}', '00000000-0000-0000-0000-0000000000b2', now());
insert into public.match_snapshots (match_id, state, last_seq, result) values
  ('30000000-0000-0000-0000-000000000001', '{}', 2, '{"kind":"tie"}'),
  ('30000000-0000-0000-0000-000000000004', '{}', 0, '{"kind":"win"}');

set local role authenticated;
insert into seen select 'today after', public.admin_overview(1);
insert into seen select 'week after', public.admin_overview(7);
create function pg_temp.added(p_period text, p_figure text, p_when text) returns int
language sql as $$
  select (a.o -> 'figures' -> p_figure ->> p_when)::int - (b.o -> 'figures' -> p_figure ->> p_when)::int
    from seen a, seen b where a.name = p_period || ' after' and b.name = p_period;
$$;
select is(pg_temp.added('today', 'matchesStarted', 'now'), 1,
  'a match starts with its first innings: not as a fixture or a walkover');
select is(pg_temp.added('today', 'matchesFinished', 'now'), 1, 'a walkover isn''t a finished match');
select is(pg_temp.added('today', 'balls', 'now'), 2, 'balls are counted');
select is(pg_temp.added('today', 'activeScorers', 'now'), 1, 'a scorer counts once');
select is(pg_temp.added('week', 'matchesStarted', 'before'), 1, 'the week before has the older match');
select is(
  (select (o ->> 'matchesLive')::int from seen where name = 'week after')
    - (select (o ->> 'matchesLive')::int from seen where name = 'week'), 1, 'live matches');
select is((select jsonb_array_length(o -> 'perDay') from seen where name = 'week after'), 30,
  'every one of the 30 days is there');
select is(
  (select (o -> 'perDay' -> 29 ->> 'matches')::int from seen where name = 'week after')
    - (select (o -> 'perDay' -> 29 ->> 'matches')::int from seen where name = 'week'), 1,
  'the last day is today');
select ok(
  not (select o::text like '%Lions%' or o::text like '%example.com%'
         or o::text like '%00000000-0000%' from seen where name = 'week after'),
  'no names, emails or ids');

select * from finish();
rollback;
