-- Knockouts: confirming who enters, making matches, planned dates and the super-over rule.
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

create function pg_temp.team(n int) returns uuid language sql immutable as
  $$ select ('10000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.player(n int) returns uuid language sql immutable as
  $$ select ('20000000-0000-0000-0000-00000000000' || n)::uuid $$;
insert into public.teams (id, name) select pg_temp.team(n), 'Team ' || n from generate_series(1, 5) n;
insert into public.players (id, name)
select pg_temp.player(n), 'Player ' || n from generate_series(1, 4) n;
insert into public.team_players (team_id, player_id)
select pg_temp.team((n + 1) / 2), pg_temp.player(n) from generate_series(1, 4) n;

select public.create_tournament('Cup', 'ko-cup',
  '{"schemaVersion":1,"name":"T5","playersPerSide":2,"superOverOnTie":false}',
  '{"schemaVersion":1,"name":"S"}',
  p_stages => '[
    {"kind":"league","name":"League","groups":[{"name":"League"}]},
    {"kind":"knockout","name":"Finals","settings":{"format":"bracket"}}]');
create temp table ids as
  select t.id as tournament_id,
         (select s.id from public.stages s where s.tournament_id = t.id and kind = 'league') as league,
         (select s.id from public.stages s where s.tournament_id = t.id and kind = 'knockout') as finals
  from public.tournaments t;
insert into public.tournament_teams (tournament_id, team_id)
select tournament_id, pg_temp.team(n) from ids, generate_series(1, 4) n;

create function pg_temp.m(key text, home int, away int, n int) returns jsonb language sql as $$
  select jsonb_build_object('key', key, 'home', pg_temp.team(home), 'away', pg_temp.team(away),
    'matchNumber', n)
$$;
create function pg_temp.enter(teams int[], matches jsonb) returns void language sql as $$
  select public.save_entrants((select finals from ids),
    (select array_agg(pg_temp.team(t.n) order by t.i) from unnest(teams) with ordinality t (n, i)),
    matches)
$$;
create function pg_temp.add(matches jsonb) returns int language sql as $$
  select public.add_knockout_matches((select finals from ids), matches)
$$;

-- ─── Confirming the teams ────────────────────────────────────────────────────
select throws_ok(
  $$ select pg_temp.enter('{1}', '[]') $$,
  '22023', 'A knockout takes 2 to 16 teams', 'one team is no knockout'
);
select throws_ok(
  $$ select pg_temp.enter('{1,2,1}', '[]') $$,
  '22023', 'A team can enter only once', 'a team enters once'
);
select throws_ok(
  $$ select pg_temp.enter('{1,5}', '[]') $$,
  '23503', null, 'only teams in the tournament enter'
);
select lives_ok(
  $$ insert into public.planned_matches (tournament_id, stage_id, bracket_key, scheduled_at, ground)
     select tournament_id, finals, 'SF1', '2027-02-27T04:00:00Z', 'Main Ground' from ids $$,
  'a match can have a date before its teams are known'
);
select lives_ok(
  $$ select pg_temp.enter('{2,1,3,4}',
       jsonb_build_array(pg_temp.m('SF1', 2, 4, 7), pg_temp.m('SF2', 1, 3, 8))) $$,
  'the organizer confirms who goes through, with the first matches'
);
select results_eq(
  $$ select entrant, team_id from public.stage_entrants order by entrant $$,
  $$ values (1, pg_temp.team(2)), (2, pg_temp.team(1)), (3, pg_temp.team(3)), (4, pg_temp.team(4)) $$,
  'in the order they enter'
);
select results_eq(
  $$ select bracket_key, match_number, scheduled_at, ground, group_id is null, status
     from public.matches order by match_number $$,
  $$ values ('SF1', 7, '2027-02-27T04:00:00Z'::timestamptz, 'Main Ground', true, 'scheduled'),
            ('SF2', 8, null, null, true, 'scheduled') $$,
  'the matches take over their planned date and ground'
);
select is((select status from public.tournaments), 'live', 'and the tournament is under way');
select ok(
  (select bool_and((playing_conditions ->> 'superOverOnTie')::boolean) from public.matches),
  'a knockout tie goes to a super over by default, whatever the tournament''s format says'
);

-- ─── Once there are matches ──────────────────────────────────────────────────
select throws_ok(
  $$ select pg_temp.enter('{1,2}', '[]') $$,
  '22023', 'This stage has matches: remove them before changing its teams',
  'the teams are fixed once there are matches'
);
delete from public.stage_entrants;
select is((select count(*)::int from public.stage_entrants), 4, 'and can''t be taken out');
select throws_ok(
  $$ select pg_temp.add(jsonb_build_array(pg_temp.m('SF1', 1, 2, 9))) $$,
  '23505', 'This match has already been made', 'a match is made once'
);
select throws_ok(
  $$ select pg_temp.add(jsonb_build_array(pg_temp.m('F', 1, 1, 9))) $$,
  '22023', 'A team can''t play itself', 'against another team'
);
select throws_ok(
  $$ select pg_temp.add(jsonb_build_array(pg_temp.m('F', 1, 5, 9))) $$,
  '22023', 'Both teams must be in the tournament', 'from the tournament'
);
select throws_ok(
  $$ select public.add_knockout_matches((select league from ids), '[]') $$,
  '22023', 'This stage is not a knockout', 'and only in a knockout'
);
select is(pg_temp.add(jsonb_build_array(pg_temp.m('F', 2, 1, 9))), 1, 'the final is made later');

-- ─── The super-over rule at the toss ─────────────────────────────────────────
insert into public.tournament_players (tournament_id, team_id, player_id)
select ids.tournament_id, tp.team_id, tp.player_id from ids, public.team_players tp;
update public.stages set settings = settings || '{"ifTied":"higherPlaced"}' where kind = 'knockout';
select public.start_fixture(
  (select id from public.matches where bracket_key = 'F'), '{"winner":"home","choice":"bat"}',
  jsonb_build_object('players', jsonb_build_array(pg_temp.player(3), pg_temp.player(4)),
    'captain', pg_temp.player(3)),
  jsonb_build_object('players', jsonb_build_array(pg_temp.player(1), pg_temp.player(2)),
    'captain', pg_temp.player(1)));
select is(
  (select playing_conditions ->> 'superOverOnTie' from public.matches where bracket_key = 'F'),
  'false', 'the stage''s tie rule is frozen at the toss');
select is(
  (select playing_conditions ->> 'tieDecidedBy' from public.matches where bracket_key = 'F'),
  'rules', 'a knockout tie follows the stage, not the scorer');
select is(
  (select public.stage_conditions(league) ->> 'superOverOnTie' from ids), 'false',
  'a league stage keeps the format''s own rule');

-- Unstarted matches can be removed; the entrants then too.
delete from public.matches where bracket_key <> 'F';
select is((select count(*)::int from public.matches), 1, 'a started final stays');

-- ─── Someone else ────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.stage_entrants), 4,
  'anyone can read who went through in a public tournament');
select throws_ok(
  $$ select pg_temp.enter('{1,2}', '[]') $$,
  '42501', 'Only the organizer can confirm the teams', 'only the organizer confirms'
);
select throws_ok(
  $$ select pg_temp.add('[]') $$,
  '42501', 'Only the organizer can make the matches', 'only the organizer makes matches'
);
select throws_ok(
  $$ insert into public.planned_matches (tournament_id, stage_id, bracket_key)
     select tournament_id, finals, 'X' from ids $$,
  '42501', null, 'only the organizer plans dates'
);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.tournaments set visibility = 'private';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from public.stage_entrants) + (select count(*)::int from public.planned_matches),
  0, 'a private tournament''s knockout is hidden');

select * from finish();
rollback;
