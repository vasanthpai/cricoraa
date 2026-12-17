-- Squad invite links and claiming a player record. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'asha@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'newbie@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'stranger@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

-- The owner's team: Asha and Bilal typed in by hand.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.teams (id, name) values ('10000000-0000-0000-0000-000000000001', 'Eagles');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Asha'),
  ('20000000-0000-0000-0000-000000000002', 'Bilal');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');

select throws_ok(
  $$ insert into public.players (name, profile_id) values
       ('Fake', '00000000-0000-0000-0000-0000000000b2') $$,
  '42501', null, 'nobody links an account by inserting a record'
);
select throws_ok(
  $$ update public.players set profile_id = '00000000-0000-0000-0000-0000000000b2'
     where id = '20000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'nor by editing one'
);
select throws_ok(
  $$ insert into public.invites (team_id, token_hash, expires_at)
     values ('10000000-0000-0000-0000-000000000001', '\x00', now() + interval '1 day') $$,
  '42501', null, 'invites are made only through create_squad_invite'
);

insert into tokens select 'first', token from public.create_squad_invite('10000000-0000-0000-0000-000000000001');
insert into tokens select 'second', token from public.create_squad_invite('10000000-0000-0000-0000-000000000001', 3);
select is(
  (select count(*)::int from public.invites where revoked_at is null),
  1, 'a new link stops the old one'
);
select ok(
  (select char_length(token) = 22 and token ~ '^[A-Za-z0-9_-]+$' from tokens where name = 'second'),
  'tokens are 128 random bits, URL-safe'
);
select is(
  (select count(*)::int from public.invites
   where token_hash = public.invite_hash((select token from tokens where name = 'second'))),
  1, 'only the hash is stored'
);
select throws_ok(
  $$ select public.create_squad_invite('10000000-0000-0000-0000-000000000001', 60) $$,
  '22023', null, 'a link lasts 30 days at most'
);

-- A stranger can't make or stop the team's link, or read its invites.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}';
select throws_ok(
  $$ select public.create_squad_invite('10000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'only the team owner makes a link'
);
select throws_ok(
  $$ select public.revoke_squad_invite('10000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'only the team owner stops it'
);
select is((select count(*)::int from public.invites), 0, 'others can''t see the team''s invites');

-- Signed out, the link shows the team but not the squad.
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(
  public.invite_preview((select token from tokens where name = 'second')) -> 'team' ->> 'name',
  'Eagles', 'anyone with the link sees the team'
);
select is(
  jsonb_array_length(public.invite_preview((select token from tokens where name = 'second')) -> 'unclaimed'),
  0, 'but not the squad until they sign in'
);
select is(
  public.invite_preview('not-a-real-token') ->> 'status', 'unknown', 'a wrong token shows nothing'
);
select is(
  public.invite_preview((select token from tokens where name = 'first')) ->> 'status',
  'revoked', 'the old link says it has stopped'
);

-- Asha signs in and claims her record.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  jsonb_array_length(public.invite_preview((select token from tokens where name = 'second')) -> 'unclaimed'),
  2, 'signed in, the squad''s unclaimed names show'
);
select throws_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'second'), false,
       '20000000-0000-0000-0000-000000000001') $$,
  '22023', null, 'accounts are for players 18 or over'
);
select throws_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'first'), true,
       '20000000-0000-0000-0000-000000000001') $$,
  '22023', null, 'a stopped link doesn''t work'
);
select is(
  public.accept_squad_invite((select token from tokens where name = 'second'), true,
    '20000000-0000-0000-0000-000000000001'),
  '20000000-0000-0000-0000-000000000001'::uuid, 'Asha claims her record'
);
select is(
  public.accept_squad_invite((select token from tokens where name = 'second'), true),
  '20000000-0000-0000-0000-000000000001'::uuid, 'joining again changes nothing'
);
update public.players set role = 'bowler' where id = '20000000-0000-0000-0000-000000000001';
select is(
  (select role from public.players where id = '20000000-0000-0000-0000-000000000001'),
  'bowler', 'the player edits their own record'
);
select ok(
  (select adult_confirmed_at is not null from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  'the profile records that they confirmed being 18 or over'
);

-- A newcomer joins with a new record; nobody can claim Asha's.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select throws_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'second'), true,
       '20000000-0000-0000-0000-000000000001') $$,
  '22023', null, 'a claimed record can''t be claimed again'
);
select lives_ok(
  $$ select public.accept_squad_invite((select token from tokens where name = 'second'), true,
       null, 'Chetan', 'keeper') $$,
  'a newcomer joins with their name and role'
);
select is(
  (select count(*)::int from public.team_players tp join public.players p on p.id = tp.player_id
   where tp.team_id = '10000000-0000-0000-0000-000000000001'
     and p.profile_id = '00000000-0000-0000-0000-0000000000c3' and p.name = 'Chetan'),
  1, 'and is in the squad'
);

-- The owner can no longer edit Asha's record, but can unlink a wrong claim.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.players set name = 'Renamed' where id = '20000000-0000-0000-0000-000000000001';
select is(
  (select name from public.players where id = '20000000-0000-0000-0000-000000000001'),
  'Asha', 'the team can''t edit a claimed record'
);
select throws_ok(
  $$ select public.unlink_player('20000000-0000-0000-0000-00000000000f') $$,
  '42501', null, 'unlinking needs the player or the team that added them'
);
select public.unlink_player('20000000-0000-0000-0000-000000000001');
select is(
  (select profile_id from public.players where id = '20000000-0000-0000-0000-000000000001'),
  null, 'the team unlinks a wrong claim; the record stays'
);

-- The newcomer leaves the squad.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
delete from public.team_players where player_id in (
  select id from public.players where profile_id = '00000000-0000-0000-0000-0000000000c3'
);
select is(
  (select count(*)::int from public.team_players tp join public.players p on p.id = tp.player_id
   where p.profile_id = '00000000-0000-0000-0000-0000000000c3'),
  0, 'a player can leave the squad'
);

select * from finish();
rollback;
