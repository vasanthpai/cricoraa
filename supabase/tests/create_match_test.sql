-- create_match: one transaction, clear errors. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'scorer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- Two teams of three, and a fifth player in both squads.
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Home'),
  ('10000000-0000-0000-0000-000000000002', 'Away');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'H1'),
  ('20000000-0000-0000-0000-000000000002', 'H2'),
  ('20000000-0000-0000-0000-000000000003', 'A1'),
  ('20000000-0000-0000-0000-000000000004', 'A2'),
  ('20000000-0000-0000-0000-000000000005', 'Both');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000005');

-- Helper: create a match with the given XIs and toss (2 players per side).
create function pg_temp.try_match(home_xi jsonb, away_xi jsonb,
  toss jsonb default '{"winner":"home","choice":"bat"}',
  away_team uuid default '10000000-0000-0000-0000-000000000002')
returns uuid language sql as $$
  select public.create_match(
    '10000000-0000-0000-0000-000000000001', away_team,
    '{"schemaVersion":1,"name":"T5 (custom)","playersPerSide":2}', toss, home_xi, away_xi,
    'private', '  Shivaji Park ')
$$;

select lives_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],
      "captain":"20000000-0000-0000-0000-000000000001","keeper":"20000000-0000-0000-0000-000000000002"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],
      "captain":"20000000-0000-0000-0000-000000000004","keeper":null}') $$,
  'a valid match is created'
);
select results_eq(
  $$ select toss ->> 'winner', visibility, ground, created_by::text, status from public.matches $$,
  $$ values ('home', 'private', 'Shivaji Park', '00000000-0000-0000-0000-0000000000a1', 'scheduled') $$,
  'the match keeps the toss, visibility, trimmed ground and creator'
);
select is(
  (select playing_conditions ->> 'name' from public.matches),
  'T5 (custom)',
  'the Playing Conditions are frozen onto the match'
);
select results_eq(
  $$ select p.name, mp.is_captain, mp.is_keeper from public.match_players mp
     join public.players p on p.id = mp.player_id order by p.name $$,
  $$ values ('A1', false, false), ('A2', true, false), ('H1', true, false), ('H2', false, true) $$,
  'both XIs are saved with captains and keeper'
);

select throws_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001"],"captain":"20000000-0000-0000-0000-000000000001"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'Each team needs exactly 2 players', 'the XI must match the players per side'
);
select throws_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"]}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'The captain must be in the playing XI', 'each XI needs a captain'
);
select throws_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000003"],"captain":"20000000-0000-0000-0000-000000000001"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'Every player must be in their team''s squad', 'players come from their own squad'
);
select throws_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000005"],"captain":"20000000-0000-0000-0000-000000000001"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000005"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  '22023', 'A player can only play for one team', 'a player in both squads plays for one side'
);
select throws_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],"captain":"20000000-0000-0000-0000-000000000001"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}',
    '{"winner":"home","choice":"field"}') $$,
  '22023', null, 'the toss choice is bat or bowl'
);
select throws_ok(
  $$ select pg_temp.try_match('{}', '{}', away_team => '10000000-0000-0000-0000-000000000001') $$,
  '22023', 'Pick two different teams', 'a team cannot play itself'
);
select is(
  (select count(*)::int from public.matches),
  1,
  'failed attempts leave no half-made matches'
);

-- Another user can't build a match from these teams.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select pg_temp.try_match('{}', '{}') $$,
  '42501', 'You can only use teams you own or captain', 'strangers can''t use these teams'
);
select is(
  (select count(*)::int from public.matches),
  0,
  'and cannot see the private match'
);

-- The captain of one team, who owns the other, can.
reset role;
update public.teams set owner_id = '00000000-0000-0000-0000-0000000000b2'
 where id = '10000000-0000-0000-0000-000000000002';
update public.players set profile_id = '00000000-0000-0000-0000-0000000000b2'
 where id = '20000000-0000-0000-0000-000000000001';
update public.team_players set is_captain = true
 where team_id = '10000000-0000-0000-0000-000000000001'
   and player_id = '20000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok(
  $$ select pg_temp.try_match(
    '{"players":["20000000-0000-0000-0000-000000000001","20000000-0000-0000-0000-000000000002"],"captain":"20000000-0000-0000-0000-000000000001"}',
    '{"players":["20000000-0000-0000-0000-000000000003","20000000-0000-0000-0000-000000000004"],"captain":"20000000-0000-0000-0000-000000000003"}') $$,
  'a captain can play a quick match with their team'
);

select * from finish();
rollback;
