-- Handing over a tournament (ADR 0023). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'neworganizer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'teamowner@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'stranger@example.com');

create temporary table tokens (name text primary key, token text);
grant all on tokens to authenticated, anon;

insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Eagles', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000002', 'Lions', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000003', 'Tigers', '00000000-0000-0000-0000-0000000000c3'),
  ('10000000-0000-0000-0000-000000000004', 'Not in it', '00000000-0000-0000-0000-0000000000a1');
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility) values
  ('30000000-0000-0000-0000-000000000001', 'Cup', 'handover-cup', '00000000-0000-0000-0000-0000000000a1',
   '{"playersPerSide":2}', '{"schemaVersion":1}', 'private'),
  ('30000000-0000-0000-0000-000000000002', 'Other', 'handover-other', '00000000-0000-0000-0000-0000000000a1',
   '{"playersPerSide":2}', '{"schemaVersion":1}', 'private');
insert into public.tournament_teams (tournament_id, team_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003');
-- 1: being scored by the organizer. 2: finished, their phone never let go. 3: not started.
-- 4: in another tournament.
insert into public.matches
  (id, home_team_id, away_team_id, playing_conditions, created_by, tournament_id, status, visibility,
   scorer_id, scorer_device_id, scorer_lock_expires_at)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid,
       '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
       '{"playersPerSide":2}', '00000000-0000-0000-0000-0000000000a1',
       case n when 4 then '30000000-0000-0000-0000-000000000002'::uuid
         else '30000000-0000-0000-0000-000000000001'::uuid end,
       case n when 1 then 'live' when 2 then 'completed' else 'scheduled' end, 'private',
       case when n < 3 then '00000000-0000-0000-0000-0000000000a1'::uuid end,
       case when n < 3 then '50000000-0000-0000-0000-000000000001'::uuid end,
       case when n < 3 then now() + interval '5 minutes' end
from generate_series(1, 4) n;

-- Only the organizer makes the link.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select throws_ok(
  $$ select public.create_tournament_owner_invite('30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'a team owner can''t hand the tournament over'
);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into tokens select 'squad', token from public.create_squad_invite('10000000-0000-0000-0000-000000000001');
insert into tokens select 'old', token
  from public.create_tournament_owner_invite('30000000-0000-0000-0000-000000000001');
insert into tokens select 'new', token
  from public.create_tournament_owner_invite('30000000-0000-0000-0000-000000000001', true);
select is(public.invite_preview((select token from tokens where name = 'old')) ->> 'status',
  'revoked', 'a new link stops the old one');
select is((select count(*)::int from public.invites where kind = 'tournament_owner'), 2,
  'the organizer sees their hand-over links');
select is(public.invite_preview((select token from tokens where name = 'new')) #>> '{tournament,isOwner}',
  'true', 'the page knows its own organizer');
select throws_ok(
  $$ select public.accept_tournament_owner_invite((select token from tokens where name = 'new'), true) $$,
  '22023', 'You already run this tournament', 'the organizer can''t use up their own link'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is((select count(*)::int from public.invites where kind = 'tournament_owner'), 0,
  'nobody else sees the links');
select throws_ok(
  $$ select public.revoke_tournament_owner_invite('30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'or stops them'
);
select throws_ok(
  $$ select public.invite_teams(gen_random_uuid()) $$, '42501', null, 'the team list is internal'
);

-- The page before accepting.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.invite_preview((select token from tokens where name = 'new')) #>> '{tournament,name}',
  'Cup', 'the link names the tournament before signing in');
select throws_ok(
  $$ select public.accept_tournament_owner_invite((select token from tokens where name = 'new'), true) $$,
  '42501', null, 'accepting needs a sign-in'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(public.invite_preview((select token from tokens where name = 'new')) #> '{tournament,teams}',
  '["Eagles", "Lions"]'::jsonb, 'and lists only the sender''s teams that come along');
select is(public.invite_preview((select token from tokens where name = 'old')) #> '{tournament,teams}',
  '[]'::jsonb, 'a stopped link lists none');
select throws_ok(
  $$ select public.accept_tournament_owner_invite((select token from tokens where name = 'new'), false) $$,
  '22023', null, 'the new organizer confirms being 18 or over'
);
select throws_ok(
  $$ select public.accept_tournament_owner_invite((select token from tokens where name = 'old'), true) $$,
  '22023', null, 'a stopped link doesn''t work'
);
select throws_ok(
  $$ select public.accept_owner_invite((select token from tokens where name = 'new'), true) $$,
  '22023', null, 'nor does the link work as a team hand-over'
);
select is(
  public.accept_tournament_owner_invite((select token from tokens where name = 'new'), true),
  '30000000-0000-0000-0000-000000000001'::uuid, 'the new organizer takes over'
);
select ok(public.owns_tournament('30000000-0000-0000-0000-000000000001'), 'and runs the tournament');
select results_eq(
  $$ delete from public.matches where id = '40000000-0000-0000-0000-000000000003' returning id $$,
  $$ values ('40000000-0000-0000-0000-000000000003'::uuid) $$,
  'its matches are theirs to manage'
);
select results_eq(
  $$ select name from public.teams where owner_id = '00000000-0000-0000-0000-0000000000b2' order by name $$,
  $$ values ('Eagles'), ('Lions') $$, 'with the old organizer''s teams in it'
);
select lives_ok(
  $$ select public.create_tournament_owner_invite('30000000-0000-0000-0000-000000000001') $$,
  'and they can hand it on'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}';
select throws_ok(
  $$ select public.accept_tournament_owner_invite((select token from tokens where name = 'new'), true) $$,
  '22023', 'This link has already been used', 'a link works once'
);

-- The old organizer keeps only what they were in the middle of.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok(not public.owns_tournament('30000000-0000-0000-0000-000000000001'),
  'the old organizer no longer runs it');
select is(
  public.take_scorer_lock('40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001')
    ->> 'granted', 'true', 'but finishes the match they were scoring');
select throws_ok(
  $$ select public.take_scorer_lock('40000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'not one that is over'
);

reset role;
select is((select owner_id from public.teams where id = '10000000-0000-0000-0000-000000000003'),
  '00000000-0000-0000-0000-0000000000c3'::uuid, 'another owner''s team stays theirs');
select is((select owner_id from public.teams where id = '10000000-0000-0000-0000-000000000004'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'and a team that isn''t in the tournament stays');
select is((select created_by from public.matches where id = '40000000-0000-0000-0000-000000000004'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'as do other tournaments'' matches');
select isnt((select revoked_at from public.invites
    where token_hash = public.invite_hash((select token from tokens where name = 'squad'))),
  null, 'the old owner''s squad links stop');
select isnt((select adult_confirmed_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  null, 'being 18 or over is recorded');

select * from finish();
rollback;
