-- Tournaments: creation, squads, fixtures, starting a fixture, and who can see and change what.
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- Three teams of two (2-a-side keeps the XIs short); player 'Both' is in Lions and Tigers.
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Lions'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers'),
  ('10000000-0000-0000-0000-000000000003', 'Eagles');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'L1'),
  ('20000000-0000-0000-0000-000000000002', 'L2'),
  ('20000000-0000-0000-0000-000000000003', 'T1'),
  ('20000000-0000-0000-0000-000000000004', 'T2'),
  ('20000000-0000-0000-0000-000000000005', 'Both'),
  ('20000000-0000-0000-0000-000000000006', 'Not in a squad');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000005');

-- ─── create_tournament ───────────────────────────────────────────────────────
select lives_ok(
  $$ select public.create_tournament(
       '  Sunday League ', 'sunday-league',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}',
       '{"schemaVersion":1,"name":"Standard"}', 'public', 2, '2027-01-03', '2027-02-28', ' Maidan ') $$,
  'a tournament is created'
);
select results_eq(
  $$ select name, slug, status, visibility, ground, owner_id::text from public.tournaments $$,
  $$ values ('Sunday League', 'sunday-league', 'draft', 'public', 'Maidan',
             '00000000-0000-0000-0000-0000000000a1') $$,
  'it keeps the trimmed name, link, ground and owner, as a draft'
);
select results_eq(
  $$ select s.kind, s.rounds, count(g.id)::int from public.stages s
     join public.groups g on g.stage_id = s.id group by s.kind, s.rounds $$,
  $$ values ('league', 2, 1) $$,
  'with a league stage and one group'
);
select throws_ok(
  $$ select public.create_tournament('Again', 'sunday-league',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}', '{"schemaVersion":1,"name":"S"}') $$,
  '23505', 'That link is taken: pick another', 'a link can only be used once'
);
select throws_ok(
  $$ select public.create_tournament('Bad link', 'Bad Link!',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}', '{"schemaVersion":1,"name":"S"}') $$,
  '23514', null, 'links are lowercase letters, digits and dashes'
);
select throws_ok(
  $$ select public.create_tournament('Dates', 'bad-dates',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}', '{"schemaVersion":1,"name":"S"}',
       'public', 1, '2027-02-01', '2027-01-01') $$,
  '23514', null, 'a tournament can''t end before it starts'
);

create temp table ids as
  select t.id as tournament_id, s.id as stage_id from public.tournaments t
  join public.stages s on s.tournament_id = t.id;
grant select on ids to authenticated;

-- ─── Teams and squads ────────────────────────────────────────────────────────
select lives_ok(
  $$ insert into public.tournament_teams (tournament_id, team_id)
     select tournament_id, unnest(array['10000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-000000000002']::uuid[]) from ids $$,
  'the organizer adds their teams'
);
select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id)
     select tournament_id, '10000000-0000-0000-0000-000000000001', p from ids,
       unnest(array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002',
                    '20000000-0000-0000-0000-000000000005']::uuid[]) p $$,
  'and registers a squad from the team''s players'
);
select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id)
     select tournament_id, '10000000-0000-0000-0000-000000000002', p from ids,
       unnest(array['20000000-0000-0000-0000-000000000003',
                    '20000000-0000-0000-0000-000000000004']::uuid[]) p $$,
  'and the other team''s squad'
);
select throws_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id)
     select tournament_id, '10000000-0000-0000-0000-000000000002',
            '20000000-0000-0000-0000-000000000005' from ids $$,
  '23505', 'Both already plays for Lions in this tournament',
  'one team per player is on by default'
);
select throws_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id)
     select tournament_id, '10000000-0000-0000-0000-000000000002',
            '20000000-0000-0000-0000-000000000006' from ids $$,
  '22023', 'Add the player to the team''s squad first',
  'a tournament squad comes from the team''s squad'
);
update public.tournaments set rules = rules || '{"oneTeamPerPlayer": false}';
select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id)
     select tournament_id, '10000000-0000-0000-0000-000000000002',
            '20000000-0000-0000-0000-000000000005' from ids $$,
  'with the rule off a player can be in two squads'
);
delete from public.tournament_players where team_id = '10000000-0000-0000-0000-000000000002'
  and player_id = '20000000-0000-0000-0000-000000000005';

-- ─── Fixtures ────────────────────────────────────────────────────────────────
select is(
  (select public.add_fixtures(stage_id,
     '[{"home":"10000000-0000-0000-0000-000000000001","away":"10000000-0000-0000-0000-000000000002","round":1,"matchNumber":1,"scheduledAt":"2027-01-03T04:00:00Z"},
       {"home":"10000000-0000-0000-0000-000000000002","away":"10000000-0000-0000-0000-000000000001","round":2,"matchNumber":2,"ground":"East Ground"}]')
   from ids),
  2, 'fixtures are added'
);
select results_eq(
  $$ select match_number, status, toss is null, visibility, ground,
            playing_conditions ->> 'name', group_id is not null
     from public.matches order by match_number $$,
  $$ values (1, 'scheduled', true, 'public', 'Maidan', 'T5', true),
            (2, 'scheduled', true, 'public', 'East Ground', 'T5', true) $$,
  'as scheduled matches with the tournament''s conditions, no toss yet'
);
select throws_ok(
  $$ select public.add_fixtures(stage_id,
       '[{"home":"10000000-0000-0000-0000-000000000001","away":"10000000-0000-0000-0000-000000000003","round":1,"matchNumber":3}]')
     from ids $$,
  '22023', 'Both teams must be in the tournament', 'only teams in the tournament'
);

-- ─── start_fixture ───────────────────────────────────────────────────────────
create function pg_temp.start(match_number int, home_xi jsonb, away_xi jsonb) returns void
language sql as $$
  select public.start_fixture(
    (select id from public.matches m where m.match_number = start.match_number),
    '{"winner":"away","choice":"bowl"}', home_xi, away_xi)
$$;

select throws_ok(
  $$ select pg_temp.start(1,
       '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000006"],"captain":"20000000-0000-0000-0000-000000000001"}',
       '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'Every player must be in their team''s tournament squad',
  'XIs come from the tournament squads'
);
update public.tournaments set playing_conditions = '{"schemaVersion":1,"name":"T5 revised","playersPerSide":2}';
select lives_ok(
  $$ select pg_temp.start(1,
       '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000005"],"captain":"20000000-0000-0000-0000-000000000005","keeper":"20000000-0000-0000-0000-000000000001"}',
       '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  'a fixture starts with the toss and both XIs'
);
select results_eq(
  $$ select toss ->> 'winner', playing_conditions ->> 'name',
            (select count(*)::int from public.match_players mp where mp.match_id = m.id)
     from public.matches m where match_number = 1 $$,
  $$ values ('away', 'T5 revised', 4) $$,
  'the conditions are frozen again at the toss'
);
select throws_ok(
  $$ select pg_temp.start(1,
       '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000005"],"captain":"20000000-0000-0000-0000-000000000005"}',
       '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'This fixture has already started', 'a fixture starts once'
);

-- Removing fixtures: only ones that haven't started.
delete from public.matches where match_number = 1;
select is((select count(*)::int from public.matches where match_number = 1), 1,
  'a started fixture can''t be removed');
delete from public.matches where match_number = 2;
select is((select count(*)::int from public.matches where match_number = 2), 0,
  'an unstarted fixture can be removed');

-- ─── Results without play ────────────────────────────────────────────────────
select public.add_fixtures(stage_id,
  '[{"home":"10000000-0000-0000-0000-000000000001","away":"10000000-0000-0000-0000-000000000002","round":3,"matchNumber":3}]')
from ids;
select public.take_scorer_lock(
  (select id from public.matches where match_number = 3), '40000000-0000-0000-0000-00000000000a');
create function pg_temp.record(p_seq int, p_type text, p_result jsonb) returns int
language sql as $$
  select public.submit_match_events(
    (select id from public.matches where match_number = 3),
    '00000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-00000000000a', p_seq,
    jsonb_build_array(jsonb_build_object(
      'seq', p_seq, 'clientId', gen_random_uuid(), 'event', jsonb_build_object('type', p_type))),
    '{"innings":[]}', p_result)
$$;
grant execute on function pg_temp.record to service_role;

set local role service_role;
select is(pg_temp.record(0, 'matchAwarded', '{"kind":"win"}'), 0,
  'a walkover is recorded without a toss');
select is((select status from public.matches where match_number = 3), 'completed',
  'and completes the fixture');
select is(pg_temp.record(1, 'undo', null), 1, 'it can be undone');
select is((select status from public.matches where match_number = 3), 'scheduled',
  'and the fixture can be started again');
set local role authenticated;
delete from public.matches where match_number = 3;
select is((select count(*)::int from public.matches where match_number = 3), 1,
  'but a fixture with events can''t be removed');

-- ─── Someone else ────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.tournament_players), 5,
  'anyone can read a public tournament''s squads');
update public.tournaments set name = 'Hijacked';
select is((select name from public.tournaments), 'Sunday League',
  'only the organizer changes the tournament');
select throws_ok(
  $$ insert into public.tournament_teams (tournament_id, team_id)
     select tournament_id, '10000000-0000-0000-0000-000000000003' from ids $$,
  '42501', null, 'only the organizer adds teams'
);
select throws_ok(
  $$ select public.add_fixtures(stage_id, '[]') from ids $$,
  '42501', 'Only the organizer can add fixtures', 'only the organizer adds fixtures'
);
select throws_ok(
  $$ select public.start_fixture((select id from public.matches limit 1),
       '{"winner":"home","choice":"bat"}', '{}', '{}') $$,
  '42501', 'Only the organizer or this match''s scorer can start it', 'only the organizer (or the match''s scorer) starts fixtures'
);

-- A private tournament is hidden from others.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.tournaments set visibility = 'private';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.tournaments), 0, 'a private tournament is hidden');
select is((select count(*)::int from public.tournament_teams), 0, 'and so are its teams');

select * from finish();
rollback;
