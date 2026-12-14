-- Groups and custom structure: stages, teams in groups, fixtures per group, format per stage.
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

create function pg_temp.team(n int) returns uuid language sql immutable as
  $$ select ('10000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.player(n int) returns uuid language sql immutable as
  $$ select ('20000000-0000-0000-0000-00000000000' || n)::uuid $$;

-- Players 1 and 2 play for Team 1; 3 and 4 for Team 2.
insert into public.teams (id, name) select pg_temp.team(n), 'Team ' || n from generate_series(1, 5) n;
insert into public.players (id, name)
select pg_temp.player(n), 'Player ' || n from generate_series(1, 4) n;
insert into public.team_players (team_id, player_id)
select pg_temp.team((n + 1) / 2), pg_temp.player(n) from generate_series(1, 4) n;

-- ─── Creating with a structure ───────────────────────────────────────────────
select lives_ok(
  $$ select public.create_tournament('Plain', 'plain-cup',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}', '{"schemaVersion":1,"name":"S"}',
       'public', 2) $$,
  'without a structure it is one league, as before'
);
select results_eq(
  $$ select s.name, s.rounds, g.name from public.stages s
     join public.groups g on g.stage_id = s.id $$,
  $$ values ('League', 2, 'League') $$,
  'with one group and the rounds asked for'
);
select lives_ok(
  $$ select public.create_tournament('Cup', 'groups-cup',
       '{"schemaVersion":1,"name":"T5","playersPerSide":2}', '{"schemaVersion":1,"name":"S"}',
       p_stages => '[
         {"kind":"league","name":" Group stage ","rounds":1,"settings":{"through":{"perGroup":1}},
          "playingConditions":null,"groups":[{"name":"Group A"},{"name":"Group B"}]},
         {"kind":"knockout","name":"Final","settings":{"format":"bracket"},
          "playingConditions":{"schemaVersion":1,"name":"T8","playersPerSide":2}}]') $$,
  'a tournament can be created with groups and a knockout'
);
create temp table ids as
  select t.id as tournament_id,
         (select s.id from public.stages s where s.tournament_id = t.id and kind = 'league') as league,
         (select s.id from public.stages s where s.tournament_id = t.id and kind = 'knockout') as final
  from public.tournaments t where slug = 'groups-cup';
create temp table grp as
  select g.name, g.id from public.groups g, ids where g.stage_id = ids.league;
select results_eq(
  $$ select s.name, s.kind, s.sort_order, s.playing_conditions ->> 'name',
            (select count(*)::int from public.groups g where g.stage_id = s.id)
     from public.stages s, ids where s.tournament_id = ids.tournament_id order by s.sort_order $$,
  $$ values ('Group stage', 'league', 0, null, 2), ('Final', 'knockout', 1, 'T8', 0) $$,
  'stages keep their order, groups and own format'
);

-- ─── Teams in groups ─────────────────────────────────────────────────────────
insert into public.tournament_teams (tournament_id, team_id)
select tournament_id, pg_temp.team(n) from ids, generate_series(1, 4) n;

create function pg_temp.place(a int[], b int[]) returns void language sql as $$
  select public.save_groups((select league from ids), jsonb_build_array(
    jsonb_build_object('id', (select id from grp where name = 'Group A'),
      'teams', (select jsonb_agg(pg_temp.team(n)) from unnest(a) n)),
    jsonb_build_object('id', (select id from grp where name = 'Group B'),
      'teams', (select jsonb_agg(pg_temp.team(n)) from unnest(b) n))))
$$;
select lives_ok($$ select pg_temp.place('{1,3}', '{2,4}') $$, 'teams are put in groups');
select lives_ok($$ select pg_temp.place('{1,2}', '{3,4}') $$, 'and moved while there are no matches');
select results_eq(
  $$ select grp.name, count(*)::int from public.group_teams gt join grp on grp.id = gt.group_id
     group by 1 order by 1 $$,
  $$ values ('Group A', 2), ('Group B', 2) $$,
  'each team is in one group'
);
select throws_ok(
  $$ select pg_temp.place('{1,2}', '{2,3}') $$,
  '22023', 'A team can be in only one group', 'a team can''t be in two groups'
);
select throws_ok(
  $$ select pg_temp.place('{1,5}', '{2,3}') $$,
  '22023', 'Every team must be in the tournament', 'only teams in the tournament'
);
select throws_ok(
  $$ select public.save_groups((select league from ids), jsonb_build_array(jsonb_build_object(
       'id', (select g.id from public.groups g where g.name = 'League'), 'teams', '[]'::jsonb))) $$,
  '22023', 'That group is not in this stage', 'only this stage''s groups'
);

-- ─── Fixtures per group ──────────────────────────────────────────────────────
create function pg_temp.fixture(home int, away int, n int) returns int language sql as $$
  select public.add_fixtures((select league from ids), jsonb_build_array(jsonb_build_object(
    'home', pg_temp.team(home), 'away', pg_temp.team(away), 'round', 1, 'matchNumber', n)))
$$;
select throws_ok(
  $$ select pg_temp.fixture(1, 3, 1) $$,
  '22023', 'Both teams must be in the same group', 'teams from different groups don''t meet'
);
select is(pg_temp.fixture(1, 2, 1) + pg_temp.fixture(3, 4, 2), 2, 'fixtures are added');
select results_eq(
  $$ select m.match_number, grp.name from public.matches m
     join grp on grp.id = m.group_id order by 1 $$,
  $$ values (1, 'Group A'), (2, 'Group B') $$,
  'each in its own group'
);
select throws_ok(
  $$ select public.add_fixtures((select final from ids), '[]') $$,
  '22023', 'Only a league stage gets its matches this way', 'a knockout gets no league fixtures'
);
select throws_ok(
  $$ select pg_temp.place('{1,3}', '{2,4}') $$,
  '22023', 'This stage has matches: remove them before changing the groups',
  'groups are fixed once there are matches'
);
delete from public.group_teams where team_id = pg_temp.team(1);
select is((select count(*)::int from public.group_teams where team_id = pg_temp.team(1)), 1,
  'a team with matches can''t leave its group');

-- ─── Changing the structure ──────────────────────────────────────────────────
create function pg_temp.save(groups jsonb, kind text default 'league', conditions jsonb default null)
returns void language sql as $$
  select public.save_structure((select tournament_id from ids), jsonb_build_array(
    jsonb_build_object('id', (select league from ids), 'kind', kind, 'name', 'Pools', 'rounds', 2,
      'settings', '{}'::jsonb, 'playingConditions', conditions, 'groups', groups)))
$$;
select throws_ok(
  $$ select pg_temp.save((select jsonb_agg(jsonb_build_object('id', id, 'name', name))
                          from grp where name = 'Group A')) $$,
  '22023', 'Group B has matches: remove them before removing the group',
  'a group with matches can''t be removed'
);
select throws_ok(
  $$ select pg_temp.save('[]', 'knockout') $$,
  '22023', 'A stage with matches can''t change between league and knockout',
  'a stage with matches keeps its kind'
);
select lives_ok(
  $$ select pg_temp.save(
       (select jsonb_agg(jsonb_build_object('id', id, 'name', 'Pool ' || right(name, 1))
                         order by name) from grp) || '[{"name":"Pool C"}]',
       'league', '{"schemaVersion":1,"name":"T10","playersPerSide":2}') $$,
  'names, rounds, the format and new groups can change'
);
select results_eq(
  $$ select s.name, s.rounds, g.name,
            (select count(*)::int from public.group_teams gt where gt.group_id = g.id)
     from ids join public.stages s on s.tournament_id = ids.tournament_id
     join public.groups g on g.stage_id = s.id order by g.sort_order $$,
  $$ values ('Pools', 2, 'Pool A', 2), ('Pools', 2, 'Pool B', 2), ('Pools', 2, 'Pool C', 0) $$,
  'teams stay in their groups'
);
select is((select count(*)::int from public.stages, ids where id = ids.final), 0,
  'a stage left out is removed');
select throws_ok(
  $$ select public.save_structure((select tournament_id from ids),
       '[{"kind":"league","name":"New","groups":[{"name":"All"}]}]') $$,
  '22023', 'Pools has matches: remove them before removing the stage',
  'but not a stage with matches'
);

-- ─── The stage's own format ──────────────────────────────────────────────────
insert into public.tournament_players (tournament_id, team_id, player_id)
select ids.tournament_id, tp.team_id, tp.player_id from ids, public.team_players tp;
select public.start_fixture(
  (select id from public.matches where match_number = 1), '{"winner":"home","choice":"bat"}',
  jsonb_build_object('players', jsonb_build_array(pg_temp.player(1), pg_temp.player(2)),
    'captain', pg_temp.player(1)),
  jsonb_build_object('players', jsonb_build_array(pg_temp.player(3), pg_temp.player(4)),
    'captain', pg_temp.player(3)));
select is((select playing_conditions ->> 'name' from public.matches where match_number = 1), 'T10',
  'the stage''s format is frozen at the toss');

-- One group in the first stage takes in every team without placing them.
insert into public.tournament_teams (tournament_id, team_id)
select id, pg_temp.team(5) from public.tournaments where slug = 'plain-cup';
select public.save_structure(t.id, (
  select jsonb_agg(jsonb_build_object('id', s.id, 'kind', 'league', 'name', s.name, 'groups',
    (select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name))
       from public.groups g where g.stage_id = s.id)))
  from public.stages s where s.tournament_id = t.id))
from public.tournaments t where slug = 'plain-cup';
select is((select count(*)::int from public.group_teams where team_id = pg_temp.team(5)), 1,
  'a single first group holds every team');

-- ─── Someone else ────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.group_teams), 5,
  'anyone can read a public tournament''s groups');
select throws_ok(
  $$ select pg_temp.place('{1}', '{2}') $$,
  '42501', 'Only the organizer can change the groups', 'only the organizer places teams'
);
select throws_ok(
  $$ select pg_temp.save('[{"name":"Mine"}]') $$,
  '42501', 'Only the organizer can change the structure',
  'only the organizer changes the structure'
);

select * from finish();
rollback;
