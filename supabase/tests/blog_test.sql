-- The blog: posts and stats blocks (docs/plans/blog.md). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'asha@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');

-- ─── Posts ───────────────────────────────────────────────────────────────────
insert into public.posts (id, slug, title, status, publish_at, author_id) values
  ('60000000-0000-0000-0000-000000000001', 'out-now', 'Out now', 'published', now() - interval '1 day', '00000000-0000-0000-0000-0000000000a1'),
  ('60000000-0000-0000-0000-000000000002', 'next-week', 'Next week', 'published', now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1'),
  ('60000000-0000-0000-0000-000000000003', 'a-draft', 'A draft', 'draft', null, '00000000-0000-0000-0000-0000000000a1');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select results_eq($$ select slug from public.posts $$, array['out-now'], 'visitors read only what is published and due');
select throws_ok($$ select author_id from public.posts $$, '42501', null, 'never who wrote it');
select throws_ok($$ insert into public.posts (slug, title) values ('mine', 'Mine') $$, '42501', null, 'nor write');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select results_eq($$ select slug from public.posts $$, array['out-now'], 'an organizer reads the same');
select throws_ok($$ insert into public.posts (slug, title) values ('mine', 'Mine') $$, '42501', null, 'and can''t write a post');
select is_empty($$ update public.posts set title = 'Hacked' returning id $$, 'or change one');
select is_empty($$ delete from public.posts returning id $$, 'or delete one');
select ok(not public.owns_image('posts/60000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg'), 'or upload a cover');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.posts), 3, 'an admin sees drafts and scheduled posts');
select lives_ok($$ insert into public.posts (slug, title) values ('new-one', 'New one') $$, 'and writes');
reset role;
select is((select author_id from public.posts where slug = 'new-one'), '00000000-0000-0000-0000-0000000000a1'::uuid, 'as the author');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update public.posts set status = 'published' where slug = 'new-one' $$, '23514', null, 'publishing needs a time');
select ok(public.owns_image('posts/60000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg'), 'and uploads covers');
select throws_ok($$ insert into public.posts (slug, title) values ('Bad Slug', 'x') $$, '23514', null, 'links are lower case');

-- ─── Stats blocks ────────────────────────────────────────────────────────────
reset role;
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
-- Asha has an account; Kiran and Dev were typed in; Bilal asked to be left out.
insert into public.players (id, name, owner_id, profile_id) values
  ('20000000-0000-0000-0000-000000000001', 'Asha', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000c3'),
  ('20000000-0000-0000-0000-000000000002', 'Kiran', '00000000-0000-0000-0000-0000000000b2', null),
  ('20000000-0000-0000-0000-000000000003', 'Dev', '00000000-0000-0000-0000-0000000000b2', null),
  ('20000000-0000-0000-0000-000000000004', 'Bilal', '00000000-0000-0000-0000-0000000000b2', null);
insert into public.excluded_players (player_id) values ('20000000-0000-0000-0000-000000000004');
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility) values
  ('30000000-0000-0000-0000-000000000001', 'Open', 'blog-open', '00000000-0000-0000-0000-0000000000b2', '{}', '{"schemaVersion":1}', 'public'),
  ('30000000-0000-0000-0000-000000000002', 'Secret', 'blog-secret', '00000000-0000-0000-0000-0000000000b2', '{}', '{"schemaVersion":1}', 'private');

-- 1: Dec 2026, T10, in the open tournament: Lions 80/2, Tigers chase 81/4 and win.
-- 2: Nov 2026, T5, quick match: Lions 50/1, Tigers 40/9. 3: private. 4: in the private tournament.
-- 5: hidden. Each of 3–5 has a huge score that must never show.
create function pg_temp.innings(side text, runs int, wickets int, balls int, target int, batters jsonb, bowlers jsonb)
returns jsonb language sql as $$
  select jsonb_build_object('battingSide', side, 'runs', runs, 'wickets', wickets, 'legalBalls', balls,
    'target', target, 'superOver', null, 'batters', batters, 'bowlers', bowlers)
$$;
create function pg_temp.bat(runs int, balls int, fours int, sixes int, status text default 'out')
returns jsonb language sql as $$
  select jsonb_build_object('runs', runs, 'balls', balls, 'fours', fours, 'sixes', sixes, 'status', status)
$$;
create function pg_temp.bowl(runs int, wickets int) returns jsonb language sql as $$
  select jsonb_build_object('runs', runs, 'wickets', wickets)
$$;
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, visibility, tournament_id)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2',
       case when n = 3 then 'private' else 'public' end,
       case n when 1 then '30000000-0000-0000-0000-000000000001'::uuid
         when 4 then '30000000-0000-0000-0000-000000000002'::uuid end
from generate_series(1, 5) n;
insert into public.hidden_pages (match_id, reason) values ('40000000-0000-0000-0000-000000000005', 'Test');
insert into public.match_events (match_id, seq, client_id, type, payload, created_by, created_at)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, 0, gen_random_uuid(), 'inningsStart', '{}',
       '00000000-0000-0000-0000-0000000000b2',
       case n when 2 then '2026-11-15 10:00+05:30'::timestamptz else '2026-12-15 10:00+05:30'::timestamptz end
from generate_series(1, 5) n;
insert into public.match_snapshots (match_id, last_seq, state, result) values
  ('40000000-0000-0000-0000-000000000001', 0, jsonb_build_object(
    'conditions', '{"oversPerInnings":10}'::jsonb,
    'result', '{"kind":"win","winner":"away"}'::jsonb,
    'innings', jsonb_build_array(
      pg_temp.innings('home', 80, 2, 60, null,
        jsonb_build_object('20000000-0000-0000-0000-000000000001', pg_temp.bat(45, 30, 4, 2),
                           '20000000-0000-0000-0000-000000000004', pg_temp.bat(70, 30, 6, 4, 'notOut')),
        jsonb_build_object('20000000-0000-0000-0000-000000000003', pg_temp.bowl(30, 2))),
      pg_temp.innings('away', 81, 4, 58, 81,
        jsonb_build_object('20000000-0000-0000-0000-000000000003', pg_temp.bat(50, 35, 3, 3, 'notOut')),
        jsonb_build_object('20000000-0000-0000-0000-000000000002', pg_temp.bowl(40, 4))))),
   '{"kind":"win","winner":"away"}'),
  ('40000000-0000-0000-0000-000000000002', 0, jsonb_build_object(
    'conditions', '{"oversPerInnings":5}'::jsonb,
    'result', '{"kind":"win","winner":"home"}'::jsonb,
    'innings', jsonb_build_array(
      pg_temp.innings('home', 50, 1, 30, null,
        jsonb_build_object('20000000-0000-0000-0000-000000000001', pg_temp.bat(30, 20, 2, 1)),
        jsonb_build_object('20000000-0000-0000-0000-000000000003', pg_temp.bowl(20, 1))),
      pg_temp.innings('away', 40, 9, 30, 51,
        jsonb_build_object('20000000-0000-0000-0000-000000000003', pg_temp.bat(10, 12, 1, 0)),
        jsonb_build_object('20000000-0000-0000-0000-000000000001', pg_temp.bowl(15, 3))))),
   '{"kind":"win","winner":"home"}');
insert into public.match_snapshots (match_id, last_seq, state, result)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, 0, jsonb_build_object(
    'conditions', '{"oversPerInnings":10}'::jsonb, 'result', '{"kind":"noResult"}'::jsonb,
    'innings', jsonb_build_array(pg_temp.innings('home', 999, 0, 60, null,
      jsonb_build_object('20000000-0000-0000-0000-000000000002', pg_temp.bat(500, 60, 50, 50)),
      jsonb_build_object('20000000-0000-0000-0000-000000000003', pg_temp.bowl(999, 9))))),
  '{"kind":"noResult"}'
from generate_series(3, 5) n;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.blog_stat('{"kind":"stat","what":"matches"}'), '{"value": 2}', 'only public, unhidden matches in public tournaments count');
select is(public.blog_stat('{"kind":"stat","what":"runs"}'), '{"value": 251}', 'runs of every innings');
select is(public.blog_stat('{"kind":"stat","what":"sixes","period":"2026-12"}'), '{"value": 9}', 'a month, in India''s time');
select is(public.blog_stat('{"kind":"stat","what":"matches","format":5}'), '{"value": 1}', 'a format');
select is(public.blog_stat('{"kind":"stat","what":"matches","tournament":"blog-open"}'), '{"value": 1}', 'a tournament');

select is(public.blog_stat('{"kind":"leaderboard","what":"runs"}') -> 'rows', '[
  {"player": "Asha", "playerId": "20000000-0000-0000-0000-000000000001", "team": "Lions", "matches": 2, "value": 75},
  {"player": null, "playerId": null, "team": "Tigers", "matches": 2, "value": 60}
]'::jsonb, 'most runs: Asha by name, a typed-in player by team only, the excluded one not at all');
select is(public.blog_stat('{"kind":"leaderboard","what":"wickets","limit":1}') -> 'rows', '[
  {"player": null, "playerId": null, "team": "Lions", "matches": 1, "value": 4}
]'::jsonb, 'most wickets, with a limit');

select is(public.blog_stat('{"kind":"records","what":"highestScores","limit":3}') -> 'rows',
  '[{"matchId": "40000000-0000-0000-0000-000000000001", "player": null, "playerId": null, "team": "Tigers", "against": "Lions", "runs": 50, "balls": 35, "notOut": true},
    {"matchId": "40000000-0000-0000-0000-000000000001", "player": "Asha", "playerId": "20000000-0000-0000-0000-000000000001", "team": "Lions", "against": "Tigers", "runs": 45, "balls": 30, "notOut": false},
    {"matchId": "40000000-0000-0000-0000-000000000002", "player": "Asha", "playerId": "20000000-0000-0000-0000-000000000001", "team": "Lions", "against": "Tigers", "runs": 30, "balls": 20, "notOut": false}]'::jsonb,
  'highest scores leave the excluded player''s 70 out');
select is(public.blog_stat('{"kind":"records","what":"bestBowling","limit":1}') -> 'rows' -> 0 ->> 'wickets', '4', 'best bowling');
select is(public.blog_stat('{"kind":"records","what":"highestTotals","limit":1}') -> 'rows' -> 0,
  '{"matchId": "40000000-0000-0000-0000-000000000001", "team": "Tigers", "against": "Lions", "runs": 81, "wickets": 4, "balls": 58}'::jsonb,
  'highest totals');
select is(public.blog_stat('{"kind":"records","what":"biggestChases"}') -> 'rows',
  '[{"matchId": "40000000-0000-0000-0000-000000000001", "team": "Tigers", "against": "Lions", "target": 81, "runs": 81, "wickets": 4, "balls": 58}]'::jsonb,
  'biggest chases: only chases that were won');

select throws_ok($$ select public.blog_stat('{"kind":"odds","what":"x"}') $$, '22023', null, 'an unknown block is refused');
select throws_ok($$ select public.blog_stat('{"kind":"stat","what":"runs","tournament":"blog-secret"}') $$, '22023', null, 'a private tournament can''t be named');
select throws_ok($$ select public.blog_stat('{"kind":"stat","what":"runs","period":"last week"}') $$, '22023', null, 'periods are months, years or all');
select throws_ok($$ select public.blog_stat('{"kind":"leaderboard","what":"runs","limit":500}') $$, '22023', null, 'at most 20 rows');

select * from finish();
rollback;
