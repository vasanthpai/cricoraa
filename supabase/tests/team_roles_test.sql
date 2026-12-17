-- Team roles: owner and captain, hand-over, tournament squads. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'captain@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'newowner@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'player@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

-- The organizer types in Eagles (Kiran, Bilal) and a private tournament with squads not final.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.teams (id, name) values ('10000000-0000-0000-0000-000000000001', 'Eagles');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Kiran'),
  ('20000000-0000-0000-0000-000000000002', 'Bilal'),
  ('20000000-0000-0000-0000-000000000003', 'Not in the squad');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
insert into public.tournaments (id, name, slug, playing_conditions, rules, visibility) values
  ('30000000-0000-0000-0000-000000000001', 'Cup', 'roles-cup', '{"playersPerSide":2}', '{"schemaVersion":1}', 'private');
insert into public.tournament_teams (tournament_id, team_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
insert into tokens select 'squad', token from public.create_squad_invite('10000000-0000-0000-0000-000000000001');

-- Kiran joins with the link and is made captain.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select public.accept_squad_invite((select token from tokens where name = 'squad'), true,
  '20000000-0000-0000-0000-000000000001');
select ok(not public.is_team_manager('10000000-0000-0000-0000-000000000001'),
  'a player is not a manager');
select is((select count(*)::int from public.tournaments where id = '30000000-0000-0000-0000-000000000001'), 0,
  'and can''t see a private tournament the team plays in');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.set_captain('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');

-- As captain, Kiran manages the team.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select ok(public.is_team_manager('10000000-0000-0000-0000-000000000001'),
  'the captain''s account manages the team');
select lives_ok(
  $$ update public.teams set home_ground = 'Maidan' where id = '10000000-0000-0000-0000-000000000001' $$,
  'the captain edits the team''s details'
);
select is((select home_ground from public.teams where id = '10000000-0000-0000-0000-000000000001'),
  'Maidan', 'and the change is saved');
select throws_ok(
  $$ update public.teams set owner_id = '00000000-0000-0000-0000-0000000000b2'
     where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'but can''t make themselves owner'
);
select lives_ok(
  $$ insert into public.players (id, name) values ('20000000-0000-0000-0000-000000000004', 'Dev');
     insert into public.team_players (team_id, player_id)
       values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004') $$,
  'the captain adds a player'
);
update public.players set role = 'bowler' where id = '20000000-0000-0000-0000-000000000002';
select is((select role from public.players where id = '20000000-0000-0000-0000-000000000002'),
  'bowler', 'and edits an unclaimed record the owner typed in');
select throws_ok(
  $$ select public.set_captain('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'only the owner chooses the captain'
);
select is_empty(
  $$ update public.team_players set is_captain = false
     where team_id = '10000000-0000-0000-0000-000000000001' returning team_id $$,
  'nor by editing the squad rows'
);
select lives_ok(
  $$ insert into public.team_contacts (team_id, name, phone)
     values ('10000000-0000-0000-0000-000000000001', 'Kiran', '98450 00000') $$,
  'the captain keeps the team''s contact'
);
select lives_ok(
  $$ select public.create_squad_invite('10000000-0000-0000-0000-000000000001') $$,
  'the captain makes the squad link'
);
select ok(public.owns_image('teams/10000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png'),
  'and uploads the logo');
select throws_ok(
  $$ select public.create_owner_invite('10000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'only the owner hands the team over'
);

-- Tournament squads: the team's managers edit them until the organizer marks them final.
select is((select count(*)::int from public.tournaments where id = '30000000-0000-0000-0000-000000000001'), 1,
  'a manager sees the private tournament their team plays in');
select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002') $$,
  'the captain picks the tournament squad'
);
select throws_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003') $$,
  '22023', null, 'only from the team''s squad (the existing check)'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.tournaments set squads_final_at = now() where id = '30000000-0000-0000-0000-000000000001';

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004') $$,
  '42501', null, 'once squads are final the team can''t add'
);
select is_empty(
  $$ delete from public.tournament_players where tournament_id = '30000000-0000-0000-0000-000000000001'
     returning player_id $$,
  'or remove'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ delete from public.tournament_players where tournament_id = '30000000-0000-0000-0000-000000000001'
       and player_id = '20000000-0000-0000-0000-000000000002' $$,
  'but the organizer still can'
);

-- Hand-over: the organizer gives Eagles to its real owner.
insert into tokens select 'owner', token from public.create_owner_invite('10000000-0000-0000-0000-000000000001');
insert into tokens select 'owner2', token from public.create_owner_invite('10000000-0000-0000-0000-000000000001');
select is(
  public.invite_preview((select token from tokens where name = 'owner')) ->> 'status',
  'revoked', 'a new hand-over link stops the old one'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is(
  public.invite_preview((select token from tokens where name = 'owner2')) ->> 'kind',
  'team_owner', 'the page knows it is a hand-over'
);
select throws_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'owner2'), true) $$,
  '22023', null, 'a hand-over link doesn''t join a squad'
);
select throws_ok(
  $$ select public.accept_owner_invite((select token from tokens where name = 'owner2'), false) $$,
  '22023', null, 'the new owner confirms being 18 or over'
);
select is(
  public.accept_owner_invite((select token from tokens where name = 'owner2'), true),
  '10000000-0000-0000-0000-000000000001'::uuid, 'the new owner takes over'
);
select is((select owner_id from public.teams where id = '10000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000c3'::uuid, 'and owns the team');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}';
select throws_ok(
  $$ select public.accept_owner_invite((select token from tokens where name = 'owner2'), true) $$,
  '22023', null, 'a hand-over link works once'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok(not public.is_team_manager('10000000-0000-0000-0000-000000000001'),
  'the old owner no longer manages the team');
select is(
  (select count(*)::int from public.tournament_players where tournament_id = '30000000-0000-0000-0000-000000000001'),
  1, 'but still runs the tournament, with the squad as it was'
);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select ok(public.is_team_manager('10000000-0000-0000-0000-000000000001'),
  'the captain still manages it under the new owner');

select * from finish();
rollback;
