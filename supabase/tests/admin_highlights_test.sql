-- The Promotion tab's figures. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Lions', '00000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-000000000002', 'Tigers', '00000000-0000-0000-0000-0000000000b2');
insert into public.players (id, name, owner_id) values
  ('20000000-0000-0000-0000-000000000001', 'Lalit', '00000000-0000-0000-0000-0000000000b2'),
  ('20000000-0000-0000-0000-000000000002', 'Tarun', '00000000-0000-0000-0000-0000000000b2');
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility) values
  ('50000000-0000-0000-0000-000000000001', 'Open Cup', 'open-cup-test', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public'),
  ('50000000-0000-0000-0000-000000000002', 'Secret Cup', 'secret-cup-test', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'private');

-- Figures are compared before and after, so the test also runs on a database with data.
create temporary table seen (name text primary key, o jsonb);
grant all on seen to authenticated;
create function pg_temp.look(label text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  insert into seen values (label || ' month', public.admin_highlights(true)), (label || ' all', public.admin_highlights(false));
end $$;
create function pg_temp.more(which text, key text) returns int language sql as $$
  select ((select o from seen where name = 'after ' || which) ->> key)::int
       - ((select o from seen where name = 'before ' || which) ->> key)::int;
$$;

set local role anon;
select throws_ok('select public.admin_highlights(true)', '42501', null, 'not for visitors');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select throws_ok('select public.admin_highlights(true)', '42501', null, 'nor organizers');
select pg_temp.look('before');
reset role;

-- Runs far above any real match, so these hold the records. 1: this month, with a super over.
-- 2: two months ago, higher. Not counted, and higher still: 3 private, 4 hidden, 5 in a private
-- tournament, 6 not finished. 7: a walkover.
create temporary table m (n int, runs int, visibility text, tournament text, result jsonb, at timestamptz);
insert into m values
  (1, 90001, 'public', '1', '{"kind":"win"}', now()),
  (2, 90002, 'public', null, '{"kind":"win"}', now() - interval '62 days'),
  (3, 90003, 'private', null, '{"kind":"win"}', now()),
  (4, 90004, 'public', null, '{"kind":"win"}', now()),
  (5, 90005, 'public', '2', '{"kind":"win"}', now()),
  (6, 90006, 'public', null, null, now()),
  (7, 90007, 'public', null, '{"kind":"win"}', now());
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, tournament_id)
select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'completed',
       visibility, ('50000000-0000-0000-0000-00000000000' || tournament)::uuid from m;
insert into public.match_events (match_id, seq, client_id, type, payload, created_by, created_at)
select ('30000000-0000-0000-0000-00000000000' || n)::uuid, 0, gen_random_uuid(),
       case n when 7 then 'matchAwarded' else 'inningsStart' end, '{}',
       '00000000-0000-0000-0000-0000000000b2', at from m;
insert into public.match_snapshots (match_id, state, last_seq, result)
select ('30000000-0000-0000-0000-00000000000' || n)::uuid, jsonb_build_object('innings', jsonb_build_array(
  jsonb_build_object('battingSide', 'home', 'runs', runs, 'wickets', 7, 'legalBalls', 30, 'superOver', null,
    'batters', jsonb_build_object('20000000-0000-0000-0000-000000000001',
      jsonb_build_object('runs', runs, 'balls', 30, 'sixes', 5, 'status', 'notOut')),
    'bowlers', jsonb_build_object('20000000-0000-0000-0000-000000000002',
      jsonb_build_object('runs', 8, 'wickets', 99))),
  jsonb_build_object('battingSide', 'away', 'runs', 99999, 'wickets', 1, 'legalBalls', 6, 'superOver', 1,
    'batters', jsonb_build_object('20000000-0000-0000-0000-000000000002',
      jsonb_build_object('runs', 99999, 'balls', 6, 'sixes', 1, 'status', 'out')),
    'bowlers', '{}'::jsonb))), 0, result from m;
insert into public.hidden_pages (match_id, reason) values ('30000000-0000-0000-0000-000000000004', 'Reported');

set local role authenticated;
select pg_temp.look('after');

select is(pg_temp.more('month', 'matches'), 1, 'one public match finished this month');
select is(pg_temp.more('all', 'matches'), 2, 'two in all: not private, hidden, unfinished or walkovers');
select is(pg_temp.more('month', 'balls'), 36, 'balls, super over included');
select is(pg_temp.more('month', 'runs'), 190000, 'runs');
select is(pg_temp.more('month', 'wickets'), 8, 'wickets');
select is(pg_temp.more('month', 'sixes'), 6, 'sixes');
select is((select o -> 'highestTotal' from seen where name = 'after month'),
  '{"matchId":"30000000-0000-0000-0000-000000000001","runs":90001,"wickets":7,"team":"Lions","against":"Tigers"}'::jsonb,
  'the highest total, without super overs');
select is((select o -> 'highestTotal' ->> 'runs' from seen where name = 'after all'), '90002', 'of all time');
select is((select o -> 'highestScore' from seen where name = 'after month'),
  '{"matchId":"30000000-0000-0000-0000-000000000001","runs":90001,"balls":30,"notOut":true,"player":"Lalit","team":"Lions","against":"Tigers"}'::jsonb,
  'the highest score');
select is((select o -> 'bestBowling' ->> 'player' from seen where name = 'after month'), 'Tarun', 'the best bowling');
select is((select o -> 'bestBowling' ->> 'team' from seen where name = 'after month'), 'Tigers', 'by the side in the field');
select is((select (o ->> 'from')::date from seen where name = 'after month'),
  date_trunc('month', now() at time zone 'Asia/Kolkata')::date, 'the month in India');
select is((select o -> 'from' from seen where name = 'after all'), 'null'::jsonb, 'no start for all time');
select ok((select o::text not like '%Secret Cup%' from seen where name = 'after all'), 'a private tournament isn''t named');
select ok((select o -> 'busiest' @> '[{"slug":"open-cup-test"}]' or jsonb_array_length(o -> 'busiest') = 3
  from seen where name = 'after month'), 'a public one can be');
select ok((select jsonb_array_length(o -> 'busiest') <= 3 from seen where name = 'after all'), 'three at most');

select * from finish();
rollback;
