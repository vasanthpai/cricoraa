-- Logos, details, captains and private contacts. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

-- Clients can't read the bucket list, so check it first.
select is(
  (select file_size_limit::int from storage.buckets where id = 'images' and public),
  1048576, 'images are public and at most 1 MB'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into public.teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Lions'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers');
insert into public.players (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Ravi'),
  ('20000000-0000-0000-0000-000000000002', 'Imran'),
  ('20000000-0000-0000-0000-000000000003', 'Not in the squad');
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
insert into public.tournaments (id, name, slug, playing_conditions, rules) values
  ('30000000-0000-0000-0000-000000000001', 'Cup', 'cup-test', '{"playersPerSide":2}', '{"schemaVersion":1}');

-- Details
select lives_ok(
  $$ update public.teams set colour = '#1f7a4d', home_ground = 'Maidan',
       logo_path = 'teams/10000000-0000-0000-0000-000000000001/a.webp'
     where id = '10000000-0000-0000-0000-000000000001' $$,
  'the owner saves team details'
);
select throws_ok(
  $$ update public.teams set logo_path = 'https://evil.example/x.png'
     where id = '10000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a logo cannot be a link to another site'
);
select throws_ok(
  $$ update public.teams set logo_path = 'teams/10000000-0000-0000-0000-000000000002/a.webp'
     where id = '10000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a logo cannot be another team''s image'
);
select throws_ok(
  $$ update public.teams set colour = 'red' where id = '10000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a colour is #rrggbb'
);
select lives_ok(
  $$ update public.tournaments set organizer_name = 'Ward 5 CC', ball_type = 'tennis',
       prizes = 'Winners 10,000', rules_notes = 'One-tip-one-hand is out',
       banner_path = 'tournaments/30000000-0000-0000-0000-000000000001/b.jpg'
     where id = '30000000-0000-0000-0000-000000000001' $$,
  'the organizer saves tournament details'
);
select throws_ok(
  $$ update public.tournaments set banner_path = 'teams/10000000-0000-0000-0000-000000000001/a.webp'
     where id = '30000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a banner must be the tournament''s own image'
);
select lives_ok(
  $$ update public.players set role = 'allRounder', batting_style = 'left',
       bowling_style = 'legSpin', jersey_number = 7
     where id = '20000000-0000-0000-0000-000000000001' $$,
  'the owner saves player details'
);
select throws_ok(
  $$ update public.players set bowling_style = 'teleport'
     where id = '20000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'bowling styles come from the list'
);

-- Captain
select public.set_captain('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');
select public.set_captain('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
select results_eq(
  $$ select player_id from public.team_players
     where team_id = '10000000-0000-0000-0000-000000000001' and is_captain $$,
  $$ values ('20000000-0000-0000-0000-000000000002'::uuid) $$,
  'a team has one captain, the last one chosen'
);
select throws_ok(
  $$ select public.set_captain('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003') $$,
  '22023', null, 'the captain must be in the squad'
);

-- Contacts
select lives_ok(
  $$ insert into public.team_contacts (team_id, name, phone)
     values ('10000000-0000-0000-0000-000000000001', 'Ravi', '+91 98765 43210') $$,
  'the owner saves a contact'
);
select throws_ok(
  $$ update public.team_contacts set phone = 'call me'
     where team_id = '10000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a phone number has digits'
);

-- Images
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images',
     'teams/10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000001.webp') $$,
  'the owner uploads a team logo'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images',
     'tournaments/30000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000002.jpg') $$,
  'the organizer uploads a banner'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images', 'anything.png') $$,
  '42501', null, 'files only go in a team''s or tournament''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images',
     'teams/10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000003.svg') $$,
  '42501', null, 'no SVG'
);

-- Another signed-in user
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select is((select count(*)::int from public.team_contacts), 0, 'others cannot read contacts');
select throws_ok(
  $$ insert into public.team_contacts (team_id, name)
     values ('10000000-0000-0000-0000-000000000002', 'Someone') $$,
  '42501', null, 'others cannot add a contact'
);
select throws_ok(
  $$ select public.set_captain('10000000-0000-0000-0000-000000000001', null) $$,
  '42501', null, 'others cannot change the captain'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images',
     'teams/10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000004.webp') $$,
  '42501', null, 'others cannot upload a logo for the team'
);
select is((select count(*)::int from storage.objects where bucket_id = 'images'), 0,
  'others cannot list images');

-- Not signed in
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.team_contacts), 0, 'visitors cannot read contacts');
select is(
  (select home_ground from public.teams where id = '10000000-0000-0000-0000-000000000001'),
  'Maidan', 'visitors see public team details'
);

select * from finish();
rollback;
