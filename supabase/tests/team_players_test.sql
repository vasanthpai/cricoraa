-- RLS for teams, players and squads. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into public.teams (id, name, short_name)
  values ('10000000-0000-0000-0000-000000000001', 'Royal Strikers', 'RS');
insert into public.players (id, name)
  values ('20000000-0000-0000-0000-000000000001', 'Ravi');

select lives_ok(
  $$ insert into public.team_players (team_id, player_id)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001') $$,
  'the team owner adds a player to the squad'
);
select is(
  (select owner_id from public.teams where id = '10000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'a new team is owned by its creator'
);

-- Another signed-in user
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select is(
  (select count(*)::int from public.team_players
    where team_id = '10000000-0000-0000-0000-000000000001'),
  1,
  'squads are readable by everyone'
);
select throws_ok(
  $$ insert into public.team_players (team_id, player_id)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002') $$,
  '42501', null,
  'another user cannot add to the squad'
);
select lives_ok(
  $$ delete from public.team_players where team_id = '10000000-0000-0000-0000-000000000001' $$,
  'a delete by another user runs'
);
select is(
  (select count(*)::int from public.team_players
    where team_id = '10000000-0000-0000-0000-000000000001'),
  1,
  '…but removes nothing'
);
update public.teams set name = 'Hacked' where id = '10000000-0000-0000-0000-000000000001';
update public.players set name = 'Hacked' where id = '20000000-0000-0000-0000-000000000001';
select is(
  (select name from public.teams where id = '10000000-0000-0000-0000-000000000001'),
  'Royal Strikers',
  'another user cannot rename the team'
);
select is(
  (select name from public.players where id = '20000000-0000-0000-0000-000000000001'),
  'Ravi',
  'another user cannot rename the player'
);
select throws_ok(
  $$ insert into public.teams (name, owner_id)
     values ('Fake', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null,
  'nobody creates a team owned by someone else'
);

select * from finish();
rollback;
