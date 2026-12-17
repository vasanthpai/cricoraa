-- Fixture scorers: a link for one match. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'scorer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

-- A private tournament with two fixtures; the scorer gets a link for the first.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Lions'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'L1'),
  ('20000000-0000-0000-0000-000000000002', 'L2'),
  ('20000000-0000-0000-0000-000000000003', 'T1'),
  ('20000000-0000-0000-0000-000000000004', 'T2');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004');
select public.create_tournament('Cup', 'scorer-cup', '{"playersPerSide":2}', '{"schemaVersion":1}', 'private');
create temporary table ids as
  select t.id as tournament_id, s.id as stage_id from public.tournaments t
  join public.stages s on s.tournament_id = t.id where t.slug = 'scorer-cup';
grant all on ids to authenticated;
insert into public.tournament_teams (tournament_id, team_id)
  select tournament_id, t from ids, unnest(array['10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002']::uuid[]) t;
insert into public.tournament_players (tournament_id, team_id, player_id)
  select tournament_id, tp.team_id, tp.player_id from ids, public.team_players tp
  where tp.team_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
select public.add_fixtures((select stage_id from ids), jsonb_build_array(
  jsonb_build_object('home', '10000000-0000-0000-0000-000000000001', 'away', '10000000-0000-0000-0000-000000000002', 'round', 1, 'matchNumber', 1),
  jsonb_build_object('home', '10000000-0000-0000-0000-000000000002', 'away', '10000000-0000-0000-0000-000000000001', 'round', 2, 'matchNumber', 2)));
create temporary table fixtures as
  select id, match_number from public.matches where tournament_id = (select tournament_id from ids);
grant all on fixtures to authenticated;

insert into tokens select 'first', token from public.create_scorer_invite((select id from fixtures where match_number = 1));
insert into tokens select 'second', token from public.create_scorer_invite((select id from fixtures where match_number = 1));
select is(
  public.invite_preview((select token from tokens where name = 'first')) ->> 'status',
  'revoked', 'a new scorer link stops the old one'
);
select is(
  public.invite_preview((select token from tokens where name = 'second')) -> 'match' ->> 'home',
  'Lions', 'the link shows the match'
);
select ok(
  public.invite_preview((select token from tokens where name = 'second')) -> 'team' = 'null'::jsonb,
  'and no team'
);
select is((select count(*)::int from public.invites where kind = 'scorer'
  and match_id = (select id from fixtures where match_number = 1)), 2,
  'the organizer sees the match''s scorer links');

-- Strangers can't send links, or see the private match.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select throws_ok(
  $$ select public.create_scorer_invite((select id from fixtures where match_number = 1)) $$,
  '42501', null, 'only the organizer sends a scorer link'
);
select is((select count(*)::int from public.matches where id in (select id from fixtures)), 0,
  'a stranger can''t see the private fixtures');

-- The scorer accepts.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select public.accept_scorer_invite((select token from tokens where name = 'second'), false) $$,
  '22023', null, 'the scorer confirms being 18 or over'
);
select throws_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'second'), true) $$,
  '22023', null, 'a scorer link doesn''t join a squad'
);
select is(
  public.accept_scorer_invite((select token from tokens where name = 'second'), true),
  (select id from fixtures where match_number = 1), 'the scorer accepts'
);
select is(
  (select count(*)::int from public.matches where id in (select id from fixtures)), 1,
  'and sees their match, not the other fixture'
);
select is((select count(*)::int from public.tournaments where id = (select tournament_id from ids)), 1,
  'and the tournament, for its squads');
select throws_ok(
  $$ select public.start_fixture((select id from fixtures where match_number = 2),
       '{"winner":"home","choice":"bat"}',
       '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}',
       '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],"captain":"20000000-0000-0000-0000-000000000001"}') $$,
  '42501', null, 'they can''t start another fixture'
);
select lives_ok(
  $$ select public.start_fixture((select id from fixtures where match_number = 1),
       '{"winner":"home","choice":"bat"}',
       '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],"captain":"20000000-0000-0000-0000-000000000001"}',
       '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  'the scorer starts their fixture: toss and XIs'
);
select is((select count(*)::int from public.match_players
  where match_id = (select id from fixtures where match_number = 1)), 4, 'with both XIs');
select is(
  public.take_scorer_lock((select id from fixtures where match_number = 1),
    '40000000-0000-0000-0000-00000000000b') ->> 'granted',
  'true', 'and takes the scorer lock'
);
select throws_ok(
  $$ select public.create_scorer_invite((select id from fixtures where match_number = 1)) $$,
  '42501', null, 'but can''t pass the match on'
);

-- A stranger can't use the used link.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select throws_ok(
  $$ select public.accept_scorer_invite((select token from tokens where name = 'second'), true) $$,
  '22023', null, 'a scorer link works once'
);

-- The organizer takes scoring back.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.remove_scorer((select id from fixtures where match_number = 1));
select is(
  (select row(assigned_scorer_id, scorer_device_id) from public.matches
   where id = (select id from fixtures where match_number = 1))::text,
  '(,)', 'removing the scorer takes their lock too'
);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select public.take_scorer_lock((select id from fixtures where match_number = 1),
       '40000000-0000-0000-0000-00000000000b') $$,
  '42501', null, 'and they can no longer score'
);
select is((select count(*)::int from public.matches where id in (select id from fixtures)), 0,
  'or see the private match');

select * from finish();
rollback;
