-- Match cards for link previews (#62). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'scorer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'assigned@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'viewer@example.com');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000a1');
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, visibility, assigned_scorer_id)
values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{}', '00000000-0000-0000-0000-0000000000a1', 'public', '00000000-0000-0000-0000-0000000000b2'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   '{}', '00000000-0000-0000-0000-0000000000a1', 'private', null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok(public.owns_image('matches/40000000-0000-0000-0000-000000000001.jpg'), 'the creator may upload the card of a public match');
select ok(not public.owns_image('matches/40000000-0000-0000-0000-000000000002.jpg'), 'never of a private one');
select ok(not public.owns_image('matches/40000000-0000-0000-0000-000000000001.png'), 'only as a JPEG');
select ok(not public.owns_image('matches/40000000-0000-0000-0000-000000000001/x.jpg'), 'only at its fixed name');
select ok(public.owns_image('teams/10000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png'), 'team pictures work as before');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('images', 'matches/40000000-0000-0000-0000-000000000001.jpg') $$,
  'the card is saved');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select ok(public.owns_image('matches/40000000-0000-0000-0000-000000000001.jpg'), 'and its assigned scorer may replace it');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is_empty(
  $$ update storage.objects set name = name where name = 'matches/40000000-0000-0000-0000-000000000001.jpg' returning name $$,
  'a viewer can''t replace it');

reset role;
delete from public.matches where id = '40000000-0000-0000-0000-000000000001';
set local role service_role;
select ok('matches/40000000-0000-0000-0000-000000000001.jpg' in (select public.orphan_images()),
  'a deleted match''s card goes with the next clean-up');

select * from finish();
rollback;
