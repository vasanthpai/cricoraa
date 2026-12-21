-- Taking public pages down and putting them back. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'other@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility) values
  ('50000000-0000-0000-0000-000000000001', 'Hidden Cup', 'hidden-cup-test', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public');
-- 1 is a quick match, 2 is in the tournament, 3 is private.
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, tournament_id)
select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live',
       case when n = 3 then 'private' else 'public' end,
       case when n = 2 then '50000000-0000-0000-0000-000000000001'::uuid end
  from generate_series(1, 3) n;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by) values
  ('30000000-0000-0000-0000-000000000001', 0, gen_random_uuid(), 'ball', '{}', '00000000-0000-0000-0000-0000000000b2');
insert into public.match_snapshots (match_id, state, last_seq) values ('30000000-0000-0000-0000-000000000001', '{}', 0);

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.hide(n int, reason text default 'Shows a phone number') returns void language sql as $$
  select public.admin_hide_page('match', ('30000000-0000-0000-0000-00000000000' || n)::uuid, reason);
$$;
create function pg_temp.sees(n int) returns boolean language sql as $$
  select exists (select 1 from public.matches where id = ('30000000-0000-0000-0000-00000000000' || n)::uuid);
$$;

-- ─── Only an admin ───────────────────────────────────────────────────────────
set local role anon;
select throws_ok('select pg_temp.hide(1)', '42501', null, 'a visitor can''t hide a page');
select throws_ok('select public.admin_hidden_pages()', '42501', null, 'nor list hidden pages');
set local role authenticated;
select pg_temp.be('c3');
select throws_ok('select pg_temp.hide(1)', '42501', null, 'nor can a user');
select throws_ok($$ select public.admin_page('tournament', 'hidden-cup-test') $$, '42501', null, 'nor look one up');
select pg_temp.be('b2');
select throws_ok('select pg_temp.hide(1)', '42501', null, 'nor the organizer');
select throws_ok('select public.admin_hidden_pages()', '42501', null, 'nor list them');

-- ─── A match ─────────────────────────────────────────────────────────────────
select pg_temp.be('a1');
select is(public.admin_page('match', '30000000-0000-0000-0000-000000000001') ->> 'name', 'Lions v Tigers', 'the admin finds it');
select is(public.admin_page('match', '30000000-0000-0000-0000-000000000003') -> 'name', 'null'::jsonb, 'a private one without its name');
select is(public.admin_page('match', 'nothing'), null, 'a wrong link finds nothing');
select throws_ok('select pg_temp.hide(3)', '22023', null, 'a private match needs no hiding');
select throws_ok($$ select pg_temp.hide(1, ' ') $$, '22023', null, 'a reason is needed');
select lives_ok('select pg_temp.hide(1)', 'hidden');
select throws_ok('select pg_temp.hide(1)', '22023', null, 'once');
select is(pg_temp.sees(1), false, 'the admin is a viewer like any other');
select is(public.admin_page('match', '30000000-0000-0000-0000-000000000001') -> 'hidden' ->> 'reason', 'Shows a phone number', 'but the panel still has it');
select is(public.admin_hidden_pages() -> 0 ->> 'name', 'Lions v Tigers', 'in the list');

set local role anon;
select is(pg_temp.sees(1), false, 'viewers don''t see the match');
select is((select count(*)::int from public.match_events where match_id = '30000000-0000-0000-0000-000000000001'), 0, 'nor its balls');
select is((select count(*)::int from public.match_snapshots where match_id = '30000000-0000-0000-0000-000000000001'), 0, 'nor its score');
select is((select count(*)::int from public.hidden_pages), 0, 'nor why');
select is(pg_temp.sees(2), true, 'other matches stay');

set local role authenticated;
select pg_temp.be('b2');
select is(pg_temp.sees(1), true, 'the organizer still sees it');
select is((select reason from public.hidden_pages), 'Shows a phone number', 'and why it is hidden');
select throws_ok('delete from public.hidden_pages', '42501', null, 'but can''t put it back');
select throws_ok($$ select public.admin_show_page('match', '30000000-0000-0000-0000-000000000001') $$, '42501', null, 'not even by asking');

select pg_temp.be('a1');
select public.admin_show_page('match', '30000000-0000-0000-0000-000000000001');
select public.admin_show_page('match', '30000000-0000-0000-0000-000000000001');
set local role anon;
select is(pg_temp.sees(1), true, 'shown again');

-- ─── A tournament ────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be('a1');
select public.admin_hide_page('tournament', '50000000-0000-0000-0000-000000000001', 'A real club’s name and logo');
set local role anon;
select is((select count(*)::int from public.tournaments where slug = 'hidden-cup-test'), 0, 'a tournament can be hidden');
select is(pg_temp.sees(2), false, 'with its matches');
select is(pg_temp.sees(1), true, 'not other ones');
set local role authenticated;
select pg_temp.be('b2');
update public.tournaments set visibility = 'private' where slug = 'hidden-cup-test';
update public.tournaments set visibility = 'public' where slug = 'hidden-cup-test';
select pg_temp.be('c3');
select is((select count(*)::int from public.tournaments where slug = 'hidden-cup-test'), 0, 'making it public again doesn''t undo it');
set local role authenticated;
select pg_temp.be('a1');
select is((public.admin_page('match', '30000000-0000-0000-0000-000000000002') ->> 'tournamentHidden')::boolean, true, 'its match says why it is gone');
select is(public.admin_page('tournament', 'hidden-cup-test') ->> 'path', '/t/hidden-cup-test', 'found by its link');

-- ─── The record ──────────────────────────────────────────────────────────────
select is(jsonb_path_query_array(public.admin_page('match', '30000000-0000-0000-0000-000000000001'), '$.actions[*].action'),
  '["showPage", "hidePage"]'::jsonb, 'everything done is recorded once');
select throws_ok('select * from public.admin_actions', '42501', null, 'in a list nobody can open');
reset role;
delete from public.matches where id = '30000000-0000-0000-0000-000000000002';
delete from public.tournaments where slug = 'hidden-cup-test';
select is((select count(*)::int from public.hidden_pages), 0, 'deleting a page forgets that it was hidden');

select * from finish();
rollback;
