-- Tournament awards. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into public.teams (id, name) values ('10000000-0000-0000-0000-000000000001', 'Lions');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Ravi'),
  ('20000000-0000-0000-0000-000000000002', 'Not in the squad');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
insert into public.tournaments (id, name, slug, playing_conditions, rules, visibility) values
  ('30000000-0000-0000-0000-000000000001', 'Cup', 'cup-awards', '{"playersPerSide":2}', '{"schemaVersion":1}', 'public'),
  ('30000000-0000-0000-0000-000000000002', 'Private Cup', 'private-awards', '{"playersPerSide":2}', '{"schemaVersion":1}', 'private');
insert into public.tournament_teams (tournament_id, team_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
insert into public.tournament_players (tournament_id, team_id, player_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');

select lives_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title, player_id, suggested_player_id)
     values ('30000000-0000-0000-0000-000000000001', 'bestBatter', 'Best batter',
       '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001') $$,
  'the owner confirms a suggested award'
);
select lives_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title, player_id, note)
     values ('30000000-0000-0000-0000-000000000001', 'custom-emerging-player', 'Emerging player',
       '20000000-0000-0000-0000-000000000001', 'Only 17') $$,
  'the owner adds an award of their own'
);
select lives_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title, player_id)
     values ('30000000-0000-0000-0000-000000000002', 'mvp', 'Most valuable player',
       '20000000-0000-0000-0000-000000000001') $$,
  'awards in a private tournament'
);
select throws_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title, player_id)
     values ('30000000-0000-0000-0000-000000000001', 'mvp', 'MVP',
       '20000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'only a player in the tournament squads can win'
);
select throws_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title)
     values ('30000000-0000-0000-0000-000000000001', 'bestBatter', 'Again') $$,
  '23505', null, 'one row per award'
);
select throws_ok(
  $$ insert into public.tournament_awards (tournament_id, award, title)
     values ('30000000-0000-0000-0000-000000000001', 'Best Batter!', 'x') $$,
  '23514', null, 'award keys are the app''s or custom-…'
);
select lives_ok(
  $$ update public.tournament_awards set player_id = null
     where award = 'bestBatter' and tournament_id = '30000000-0000-0000-0000-000000000001' $$,
  'the owner clears a pick; the suggestion stays'
);
select is(
  (select suggested_player_id from public.tournament_awards where award = 'bestBatter'),
  '20000000-0000-0000-0000-000000000001'::uuid, 'the suggestion is kept beside the pick'
);

-- Someone else: reads public awards only, and can't change them.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from public.tournament_awards), 2,
  'another user reads the public tournament''s awards only'
);
select is_empty(
  $$ update public.tournament_awards set title = 'Hacked' returning id $$,
  'another user can''t change awards'
);

set local role anon;
select is(
  (select count(*)::int from public.tournament_awards), 2,
  'anyone with the link reads a public tournament''s awards'
);

select * from finish();
rollback;
