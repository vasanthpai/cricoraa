-- Support gives a wrong name's balls to the right player. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
insert into public.players (id, name, owner_id)
select ('20000000-0000-0000-0000-00000000000' || n)::uuid, 'Player ' || n, '00000000-0000-0000-0000-0000000000b2'
  from generate_series(1, 5) n;
-- 1, 2 and 3 are Lions, 4 and 5 are Tigers; 3 and 5 aren't playing.
insert into public.team_players (team_id, player_id)
select ('10000000-0000-0000-0000-00000000000' || case when n < 4 then 1 else 2 end)::uuid,
       ('20000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, toss, scorer_id, scorer_device_id, scorer_lock_expires_at) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live', 'public',
   '{"winner":"home","choice":"bat"}', '00000000-0000-0000-0000-0000000000b2',
   '40000000-0000-0000-0000-00000000000b', now() + interval '5 minutes');
insert into public.match_players (match_id, team_id, player_id, is_captain) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', true),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', false),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004', false);
insert into public.match_events (match_id, seq, client_id, type, payload, created_by) values
  ('30000000-0000-0000-0000-000000000001', 0, gen_random_uuid(), 'inningsStart', '{"type":"inningsStart"}',
   '00000000-0000-0000-0000-0000000000b2');

create function pg_temp.move(p_out int, p_in int, device text default 'a', next_seq int default 1) returns void language sql as $$
  select public.admin_move_player('30000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-0000000000a1', ('40000000-0000-0000-0000-00000000000' || device)::uuid,
    ('20000000-0000-0000-0000-00000000000' || p_out)::uuid, ('20000000-0000-0000-0000-00000000000' || p_in)::uuid,
    next_seq, '{"innings":[]}', null);
$$;

set local role authenticated;
select throws_ok('select pg_temp.move(1, 3)', '42501', null, 'nobody calls it from the app, not even an admin');

set local role service_role;
select throws_ok('select pg_temp.move(1, 3)', '42501', null, 'not while nobody asked for help');
reset role;
insert into public.support_requests (match_id, note, asked_by, until) values
  ('30000000-0000-0000-0000-000000000001', 'Wrong name', '00000000-0000-0000-0000-0000000000b2', now() + interval '1 day');
insert into public.support_fixes (match_id, admin_id, reason) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'It was player 3');

set local role service_role;
select throws_ok('select pg_temp.move(1, 3)', '22023', 'Another phone is scoring this match. Take over scoring first',
  'not while the scorer''s phone has the match');
reset role;
update public.matches set scorer_device_id = '40000000-0000-0000-0000-00000000000a';
set local role service_role;
select throws_ok('select pg_temp.move(3, 1)', '22023', null, 'the player going out must be playing');
select throws_ok('select pg_temp.move(1, 2)', '22023', null, 'two players can''t become one');
select throws_ok('select pg_temp.move(1, 5)', '22023', null, 'nor one of the other team');
select throws_ok('select pg_temp.move(1, 3, next_seq => 0)', 'CR409', null, 'a ball that arrived meanwhile is noticed');
select is((select count(*)::int from public.match_events where match_id = '30000000-0000-0000-0000-000000000001'), 1, 'a refusal writes nothing');

select lives_ok('select pg_temp.move(1, 3)', 'support moves the balls');
reset role;
select is((select payload from public.match_events where match_id = '30000000-0000-0000-0000-000000000001' and seq = 1),
  '{"type":"replacePlayer","playerId":"20000000-0000-0000-0000-000000000001","byId":"20000000-0000-0000-0000-000000000003"}'::jsonb,
  'as a new event');
select is((select is_captain from public.match_players where player_id = '20000000-0000-0000-0000-000000000003'), true, 'the right player is in the XI, as captain');
select is((select count(*)::int from public.match_players where player_id = '20000000-0000-0000-0000-000000000001'), 0, 'the wrong one is out');
select is((select last_seq from public.match_snapshots where match_id = '30000000-0000-0000-0000-000000000001'), 1, 'the snapshot is up to date');
select is((select status::text from public.matches where id = '30000000-0000-0000-0000-000000000001'), 'live', 'the match goes on');
select is((select fixes from public.support_fixes where match_id = '30000000-0000-0000-0000-000000000001'), 1, 'counted once, so the reason is shown');

set local role anon;
select is((select row(after ->> 'name', after -> 'withBalls', by_support)::text from public.match_changes),
  '("Player 3",true,t)', 'everyone sees who came in, with the balls, by support');
select throws_ok('select changed_by from public.match_changes', '42501', null, 'but not which account did it');

select * from finish();
rollback;
