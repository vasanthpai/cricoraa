-- Past players: moving out and back, who may, what a past player can't be, and invites.
-- Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'asha@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'stranger@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.past(p_player text) returns boolean language sql as $$
  select left_at is not null from public.team_players
   where team_id = '1b000000-0000-0000-0000-000000000001' and player_id = p_player::uuid;
$$;

-- The owner's team: Asha (with an account, the captain) and Bilal (typed in).
set local role authenticated;
select pg_temp.be('a1');
insert into public.teams (id, name) values ('1b000000-0000-0000-0000-000000000001', 'Eagles');
insert into public.players (id, name) values
  ('2b000000-0000-0000-0000-000000000001', 'Asha'),
  ('2b000000-0000-0000-0000-000000000002', 'Bilal');
insert into public.team_players (team_id, player_id) values
  ('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001'),
  ('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002');
reset role;
update public.players set profile_id = '00000000-0000-0000-0000-0000000000b2'
 where id = '2b000000-0000-0000-0000-000000000001';
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules) values
  ('5b000000-0000-0000-0000-000000000001', 'Past Cup', 'past-cup-pp', '00000000-0000-0000-0000-0000000000a1', '{}', '{}');
insert into public.tournament_teams (tournament_id, team_id) values
  ('5b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001');
insert into public.tournament_players (tournament_id, team_id, player_id) values
  ('5b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002');
set local role authenticated;
select public.set_captain('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001');

-- ─── Who may ─────────────────────────────────────────────────────────────────
select pg_temp.be('d4');
select throws_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002', true) $$,
  '42501', null, 'a stranger can''t move a player out'
);
select pg_temp.be('a1');
select lives_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002', true) $$,
  'the owner moves Bilal to past players'
);
select is(pg_temp.past('2b000000-0000-0000-0000-000000000002'), true, 'Bilal is a past player');
select is(
  (select count(*)::int from public.team_players where team_id = '1b000000-0000-0000-0000-000000000001'),
  2, 'nobody is deleted'
);
select is(
  (select count(*)::int from public.tournament_players where player_id = '2b000000-0000-0000-0000-000000000002'),
  1, 'a tournament squad he was already in keeps him'
);
select throws_ok(
  $$ select public.set_captain('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002') $$,
  '22023', null, 'a past player can''t be captain'
);
reset role;
delete from public.tournament_players where player_id = '2b000000-0000-0000-0000-000000000002';
select throws_ok(
  $$ insert into public.tournament_players (tournament_id, team_id, player_id) values
       ('5b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002') $$,
  '22023', null, 'nor go into a tournament squad'
);
set local role authenticated;
select lives_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002', false) $$,
  'the owner brings him back'
);
select is(pg_temp.past('2b000000-0000-0000-0000-000000000002'), false, 'Bilal is in the squad again');

-- ─── A player leaves, and comes back by the invite link ─────────────────────
select pg_temp.be('b2');
select lives_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000002', true) $$,
  'as captain, Asha manages the squad too'
);
select lives_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001', true) $$,
  'Asha leaves the team'
);
select is(pg_temp.past('2b000000-0000-0000-0000-000000000001'), true, 'and is a past player');
select is(
  (select is_captain from public.team_players where player_id = '2b000000-0000-0000-0000-000000000001'),
  false, 'no longer captain, so she no longer manages the team'
);
select is(public.is_team_manager('1b000000-0000-0000-0000-000000000001'), false, 'she can''t edit it');
select throws_ok(
  $$ select public.set_past_player('1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001', false) $$,
  '42501', null, 'nor bring herself back'
);
select pg_temp.be('a1');
insert into tokens select 'join', token from public.create_squad_invite('1b000000-0000-0000-0000-000000000001');
select pg_temp.be('b2');
select is(
  public.invite_preview((select token from tokens where name = 'join')) -> 'alreadyIn',
  'false'::jsonb, 'the link asks her to join again'
);
select is(
  public.accept_squad_invite((select token from tokens where name = 'join'), true),
  '2b000000-0000-0000-0000-000000000001'::uuid, 'she joins with her own record'
);
select is(pg_temp.past('2b000000-0000-0000-0000-000000000001'), false, 'and is back in the squad');

select * from finish();
rollback;
