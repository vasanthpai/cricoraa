-- The Tournaments page list: what each person sees, filters, search, order and "Load more".
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'team-owner@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000c3');

-- 1 public, setting up, starts in March; 2 public, under way, no dates; 3 private;
-- 4 public but hidden; 5 public, finished, starts in January.
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility, status, starts_on, ground, organizer_name, created_at)
values
  ('50000000-0000-0000-0000-000000000001', 'Sunday League', 'sunday-league-lt', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public', 'draft', '2100-03-01', 'Jayanagar', 'Ravi', '2099-12-01 10:00+00'),
  ('50000000-0000-0000-0000-000000000002', 'Box Cup', 'box-cup-lt', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public', 'live', null, null, null, '2099-12-02 10:00+00'),
  ('50000000-0000-0000-0000-000000000003', 'Private Cup', 'private-cup-lt', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'private', 'live', null, null, null, '2099-12-03 10:00+00'),
  ('50000000-0000-0000-0000-000000000004', 'Hidden Cup', 'hidden-cup-lt', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public', 'live', null, null, null, '2099-12-04 10:00+00'),
  ('50000000-0000-0000-0000-000000000005', 'Winter Shield', 'winter-shield-lt', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public', 'completed', '2100-01-10', null, null, '2099-12-05 10:00+00');
insert into public.tournament_teams (tournament_id, team_id) values
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001');

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
-- Test rows are dated 2099 so they sort first among any rows already there.
-- The last digit of each listed tournament, in order: '5,2,1'.
create function pg_temp.ids(p_scope text default 'public', p_status text default null,
  p_search text default null, p_by_start boolean default false,
  p_after_at timestamptz default null, p_after_id uuid default null, p_limit int default 20)
returns text language sql as $$
  select coalesce(string_agg(right(id::text, 1), ',' order by n), '')
  from (
    select id, row_number() over () n
    from public.list_tournaments(p_scope, p_status, p_search, p_by_start, p_after_at, p_after_id, p_limit)
  ) l
  -- Only this test's rows: a local database may hold others.
  where id::text like '50000000-%';
$$;

select pg_temp.be('a1');
select lives_ok($$ select public.admin_hide_page('tournament', '50000000-0000-0000-0000-000000000004', 'Rude name') $$, 'tournament 4 is hidden');

-- ─── Visitors ────────────────────────────────────────────────────────────────
set local role anon;
-- A visitor has no account: no claims left over from the admin above.
select set_config('request.jwt.claims', '', true);
select is(pg_temp.ids(), '5,2,1', 'a visitor sees public tournaments, newest first: not private or hidden ones');
select is(pg_temp.ids(p_by_start => true), '1,5,2', 'or by start date, latest first; no dates counts from when it was made');
select is(pg_temp.ids(p_status => 'upcoming'), '1', 'setting up');
select is(pg_temp.ids(p_status => 'live'), '2', 'under way');
select is(pg_temp.ids(p_status => 'finished'), '5', 'finished');
select is(pg_temp.ids(p_search => 'cup'), '2', 'by name');
select is(pg_temp.ids(p_search => 'jayanagar'), '1', 'by ground');
select is(pg_temp.ids(p_search => 'ravi'), '1', 'by organizer');
select throws_ok($$ select pg_temp.ids('mine') $$, '42501', null, 'a visitor has no tournaments of their own');
select throws_ok($$ select pg_temp.ids(p_status => 'draft') $$, '22023', null, 'an unknown status is refused');
select is(pg_temp.ids(p_limit => 2), '5,2', 'a page of two');
select is(pg_temp.ids(p_after_at => '2099-12-02 10:00+00', p_after_id => '50000000-0000-0000-0000-000000000002'),
  '1', 'then the rest after the last row shown');
select is((select team_count from public.list_tournaments(p_search => 'winter')), 1, 'with its number of teams');

-- ─── Signed in ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('b2');
select is(pg_temp.ids('mine'), '5,4,3,2,1', 'the organizer: their own, private and hidden included');
select is(pg_temp.ids(), '5,2,1', 'all public is what visitors see, even for the organizer');
select pg_temp.be('c3');
select is(pg_temp.ids('mine'), '5,3', 'a team owner: the tournaments their team is in');

select * from finish();
rollback;
