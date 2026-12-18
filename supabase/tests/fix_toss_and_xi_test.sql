-- Fixing a wrong toss or playing XI. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'scorer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com');
create temporary table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Lions'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers');
insert into public.players (id, name)
  select ('20000000-0000-0000-0000-00000000000' || n)::uuid, 'P' || n from generate_series(1, 7) n;
-- Lions: P1 P2 P3; Tigers: P4 P5 P6. P7 is in nobody's squad.
insert into public.team_players (team_id, player_id)
  select case when n <= 3 then '10000000-0000-0000-0000-000000000001'::uuid
              else '10000000-0000-0000-0000-000000000002'::uuid end,
         ('20000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 6) n;
insert into ids select 'match', public.create_match(
  '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
  '{"playersPerSide":2}', '{"winner":"home","choice":"bat"}',
  '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],"captain":"20000000-0000-0000-0000-000000000001","keeper":null}',
  '{"players":["20000000-0000-0000-0000-000000000004","20000000-0000-0000-0000-000000000005"],"captain":"20000000-0000-0000-0000-000000000004","keeper":null}',
  'private');

create function pg_temp.m() returns uuid language sql as $$ select id from ids where name = 'match' $$;
create function pg_temp.p(n int) returns uuid language sql as $$
  select ('20000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.toss(winner text, choice text, device text default 'a') returns void
language sql as $$
  select public.change_toss(pg_temp.m(), ('40000000-0000-0000-0000-00000000000' || device)::uuid,
    jsonb_build_object('winner', winner, 'choice', choice)) $$;
create function pg_temp.swap(p_out int, p_in int, device text default 'a') returns void
language sql as $$
  select public.swap_player(pg_temp.m(), ('40000000-0000-0000-0000-00000000000' || device)::uuid,
    pg_temp.p(p_out), pg_temp.p(p_in)) $$;

-- ─── Before the first ball ───────────────────────────────────────────────────
select lives_ok($$ select pg_temp.toss('away', 'bat') $$, 'the organizer changes the toss');
select is((select toss from public.matches where id = pg_temp.m()),
  '{"winner":"away","choice":"bat"}'::jsonb, 'and it is saved');
select is((select before ->> 'winner' from public.match_changes where match_id = pg_temp.m()), 'home',
  'with the old toss on record');
select pg_temp.toss('away', 'bat');
select is((select count(*)::int from public.match_changes where match_id = pg_temp.m()), 1,
  'the same toss again changes nothing');
select throws_ok($$ select pg_temp.toss('nobody', 'bat') $$, '22023', null, 'a toss needs a winner');

select lives_ok($$ select pg_temp.swap(1, 3) $$, 'a player is swapped for one from the squad');
select is((select is_captain from public.match_players where match_id = pg_temp.m()
  and player_id = pg_temp.p(3)), true, 'who takes over as captain');
select is((select count(*)::int from public.match_players where match_id = pg_temp.m()), 4,
  'the XIs stay complete');
select is((select after ->> 'name' from public.match_changes where match_id = pg_temp.m()
  and kind = 'player'), 'P3', 'and the swap is on record');
select throws_ok($$ select pg_temp.swap(1, 2) $$, '22023', null, 'only someone in the XI goes out');
select throws_ok($$ select pg_temp.swap(2, 3) $$, '22023', null, 'nobody plays twice');
select throws_ok($$ select pg_temp.swap(2, 6) $$, '22023', null, 'nobody comes from the other squad');
select throws_ok($$ select pg_temp.swap(2, 7) $$, '22023', null, 'or from no squad');

-- ─── Nobody gets around the record ───────────────────────────────────────────
select throws_ok($$ update public.matches set toss = null where id = pg_temp.m() $$, '42501', null,
  'the creator can''t write the toss directly');
select throws_ok($$ delete from public.match_players where match_id = pg_temp.m() $$, '42501', null,
  'or the XI');
select throws_ok($$ delete from public.match_changes $$, '42501', null, 'or the record of changes');
select throws_ok($$ select changed_by from public.match_changes $$, '42501', null,
  'the record doesn''t show which account it was');
select lives_ok($$ update public.matches set ground = 'Maidan' where id = pg_temp.m() $$,
  'the ground can still be changed');

-- ─── Who ─────────────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select throws_ok($$ select pg_temp.toss('home', 'bat') $$, '42501', null, 'a stranger changes nothing');
select is((select count(*)::int from public.match_changes where match_id = pg_temp.m()), 0,
  'or sees what changed in a private match');
reset role;
update public.matches set assigned_scorer_id = '00000000-0000-0000-0000-0000000000b2',
  scorer_id = '00000000-0000-0000-0000-0000000000b2',
  scorer_device_id = '40000000-0000-0000-0000-00000000000b', status = 'live'
  where id = pg_temp.m();
-- P5 bowls to P2 and P3: Lions batted first.
insert into public.match_snapshots (match_id, state, last_seq)
  values (pg_temp.m(), jsonb_build_object('innings', jsonb_build_array(jsonb_build_object(
    'battingSide', 'home', 'battingOrder', jsonb_build_array(pg_temp.p(2), pg_temp.p(3)),
    'bowlerId', pg_temp.p(5)))), 1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select pg_temp.toss('home', 'bat') $$, '22023', null,
  'the organizer''s phone can''t change a match another phone is scoring');

-- ─── After balls were scored, on the scoring phone ───────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$ select pg_temp.toss('away', 'bowl', 'b') $$,
  'the scorer changes who won, when the same team batted first');
select throws_ok($$ select pg_temp.toss('away', 'bat', 'b') $$, '22023', null,
  'but not who batted first');
select throws_ok($$ select pg_temp.swap(5, 6, 'b') $$, '22023', null, 'the bowler has taken part');
select lives_ok($$ select pg_temp.swap(4, 6, 'b') $$, 'a player who hasn''t can still be swapped');

-- A corrected match: P6 was named before the correction, so an undo could bring them back.
reset role;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by) values
  (pg_temp.m(), 0, gen_random_uuid(), 'bowlerChange', jsonb_build_object('playerId', pg_temp.p(6)), '00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
savepoint undone;
select lives_ok($$ select pg_temp.swap(6, 4, 'b') $$, 'someone picked by mistake and undone can go');
rollback to savepoint undone;
reset role;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by) values
  (pg_temp.m(), 1, gen_random_uuid(), 'correction', '{}', '00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok($$ select pg_temp.swap(6, 4, 'b') $$, '22023', null,
  'but not when undoing a correction could bring them back');

set local role anon;
select throws_ok($$ select public.change_toss(null, null, null) $$, '42501', null, 'signed out: nothing');

select * from finish();
rollback;
