-- One team per player, by account as well as by record (#73). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'asha@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

-- Eagles and Tigers each typed in their own "Asha"; a third record has the same name.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Eagles'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Asha'),
  ('20000000-0000-0000-0000-000000000002', 'Asha'),
  ('20000000-0000-0000-0000-000000000003', 'Asha R'),
  ('20000000-0000-0000-0000-000000000004', 'Ravi');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'),
  -- The same record can be in two teams' squads (ADR 0010); a tournament takes one.
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004');
insert into public.tournaments (id, name, slug, playing_conditions, rules, visibility) values
  ('30000000-0000-0000-0000-000000000001', 'Cup', 'one-team-cup', '{"playersPerSide":2}', '{"schemaVersion":1}', 'public'),
  ('30000000-0000-0000-0000-000000000002', 'Open', 'open-cup', '{"playersPerSide":2}', '{"schemaVersion":1,"oneTeamPerPlayer":false}', 'public');
insert into public.tournament_teams (tournament_id, team_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002');
-- Before anyone has an account, the two Ashas are two people: both play in Cup.
insert into public.tournament_players (tournament_id, team_id, player_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004');

select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003') $$,
  'two typed-in records with similar names are not refused (the app warns)'
);
select throws_like(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004') $$,
  'Ravi already plays for Eagles in this tournament%', 'the same record in a second team is refused, by name'
);

-- Asha signs up and claims both records: in Eagles first, then Tigers.
insert into tokens select 'eagles', token from public.create_squad_invite('10000000-0000-0000-0000-000000000001');
insert into tokens select 'tigers', token from public.create_squad_invite('10000000-0000-0000-0000-000000000002');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select public.accept_squad_invite((select token from tokens where name = 'eagles'), true,
  '20000000-0000-0000-0000-000000000001');
select throws_like(
  $$ select public.accept_squad_invite((select token from tokens where name = 'tigers'), true,
       '20000000-0000-0000-0000-000000000002') $$,
  'You already play for Eagles in Cup%',
  'claiming a record that would put one person in two teams of a tournament is refused'
);
select is(
  (select profile_id from public.players where id = '20000000-0000-0000-0000-000000000002'),
  null, 'and the record stays unclaimed'
);

-- The organizer takes Tigers' Asha out of Cup; the claim goes through, and Cup then refuses
-- her account in Tigers.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
delete from public.tournament_players where tournament_id = '30000000-0000-0000-0000-000000000001'
  and player_id = '20000000-0000-0000-0000-000000000002';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'tigers'), true,
       '20000000-0000-0000-0000-000000000002') $$,
  'with no clash, the second record is claimed'
);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_like(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002') $$,
  'Asha already plays for Eagles in this tournament%',
  'the same account in a second team is refused, though the records differ'
);
select lives_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
       ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002') $$,
  'a tournament with the rule off allows both'
);
select is(
  (select count(*)::int from public.tournament_players where tournament_id = '30000000-0000-0000-0000-000000000001'),
  3, 'Cup still has one Asha (and Asha R, and Ravi)'
);

select * from finish();
rollback;
