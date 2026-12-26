-- Admin lists of every match and tournament: who may call them, filters, search, pages, and
-- what a private match or tournament keeps to itself (ADR 0021). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'owner@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.teams (id, name, owner_id) values
  ('1a000000-0000-0000-0000-000000000001', 'Zebras Adm', '00000000-0000-0000-0000-0000000000b2'),
  ('1a000000-0000-0000-0000-000000000002', 'Yaks Adm', '00000000-0000-0000-0000-0000000000b2');
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility, status, organizer_name, created_at)
values
  ('5a000000-0000-0000-0000-000000000001', 'Adm Open', 'adm-open', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'public', 'live', 'Adm Ravi', '2099-10-01 10:00+00'),
  ('5a000000-0000-0000-0000-000000000002', 'Adm Secret', 'adm-secret', '00000000-0000-0000-0000-0000000000b2', '{}', '{}', 'private', 'draft', 'Adm Ravi', '2099-10-02 10:00+00');
insert into public.tournament_teams (tournament_id, team_id) values
  ('5a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000001');

-- 1 public live in Adm Open, a ball refused; 2 private finished; 3 private live, help asked,
-- a phone scoring; 4 public scheduled in the private Adm Secret, hidden; 5 public finished,
-- only refused because another phone held it. Dated 2099 so they sort first.
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, status, visibility, tournament_id, created_at)
values
  ('4a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live', 'public', '5a000000-0000-0000-0000-000000000001', '2099-11-01 10:00+00'),
  ('4a000000-0000-0000-0000-000000000002', '1a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'completed', 'private', null, '2099-11-02 10:00+00'),
  ('4a000000-0000-0000-0000-000000000003', '1a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'live', 'private', null, '2099-11-03 10:00+00'),
  ('4a000000-0000-0000-0000-000000000004', '1a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'scheduled', 'public', '5a000000-0000-0000-0000-000000000002', '2099-11-04 10:00+00'),
  ('4a000000-0000-0000-0000-000000000005', '1a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000b2', 'completed', 'public', null, '2099-11-05 10:00+00');
update public.matches set scorer_device_id = gen_random_uuid(), scorer_lock_expires_at = now() + interval '5 minutes'
 where id = '4a000000-0000-0000-0000-000000000003';
insert into public.match_events (match_id, seq, client_id, type, payload, created_by, created_at)
  select '4a000000-0000-0000-0000-000000000001', seq, gen_random_uuid(), 'ball', '{}',
         '00000000-0000-0000-0000-0000000000b2', now() - interval '2 hours'
    from generate_series(0, 1) seq;
insert into public.sync_refusals (match_id, reason, seq, last_at) values
  ('4a000000-0000-0000-0000-000000000001', 'rejected', 2, now() - interval '1 hour'),
  ('4a000000-0000-0000-0000-000000000005', 'lockHeld', 0, now() - interval '1 hour');
insert into public.support_requests (match_id, note, asked_by) values
  ('4a000000-0000-0000-0000-000000000003', 'Wrong bowler in over 2', '00000000-0000-0000-0000-0000000000b2');

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
$$;
-- The last digit of each listed match, in order: '5,4,3'. Only this test's rows: a local
-- database may hold others.
create function pg_temp.matches(p_status text default null, p_problem text default null,
  p_search text default null)
returns text language sql as $$
  select coalesce(string_agg(right(r->>'matchId', 1), ',' order by n), '')
  from jsonb_array_elements(
    public.admin_list_matches(p_status, p_problem, p_search)->'rows'
  ) with ordinality as l(r, n)
  where r->>'matchId' like '4a000000-%';
$$;
create function pg_temp.match(n int) returns jsonb language sql as $$
  select public.admin_list_matches(p_search => '4a000000-0000-0000-0000-00000000000' || n)->'rows'->0;
$$;
create function pg_temp.tournaments(p_status text default null, p_search text default null)
returns text language sql as $$
  select coalesce(string_agg(right(r->>'tournamentId', 1), ',' order by n), '')
  from jsonb_array_elements(
    public.admin_list_tournaments(p_status, p_search)->'rows'
  ) with ordinality as l(r, n)
  where r->>'tournamentId' like '5a000000-%';
$$;
create function pg_temp.tournament(n int) returns jsonb language sql as $$
  select public.admin_list_tournaments(p_search => '5a000000-0000-0000-0000-00000000000' || n)->'rows'->0;
$$;

set local role authenticated;
select pg_temp.be('a1');
select lives_ok($$ select public.admin_hide_page('match', '4a000000-0000-0000-0000-000000000004', 'Rude team name') $$, 'match 4 is hidden');

-- ─── Matches ─────────────────────────────────────────────────────────────────
select is(pg_temp.matches(), '5,4,3,2,1', 'every match, private ones too, newest first');
select is(pg_temp.matches(p_status => 'live'), '3,1', 'by status');
select is(pg_temp.matches(p_problem => 'refused'), '1', 'a refused ball; another phone holding it is not one');
select is(pg_temp.matches(p_problem => 'lock'), '3', 'a phone holds it');
select is(pg_temp.matches(p_problem => 'help'), '3', 'its people asked for help');
select is(pg_temp.matches(p_problem => 'hidden'), '4', 'hidden');
select is(pg_temp.matches(p_search => 'zebras ADM'), '5,4,3,1', 'by team, but not a private match nobody asked help for');
select is(pg_temp.matches(p_search => 'adm open'), '1', 'by a public tournament');
select is(pg_temp.matches(p_search => 'adm secret'), '', 'not by a private tournament');
select is(pg_temp.matches(p_search => '4A000000-0000-0000-0000-000000000002'), '2', 'any match by its ID');
select is(pg_temp.match(2)->'teams', 'null'::jsonb, 'a private match shows no teams');
select is(pg_temp.match(3)->'teams', '["Zebras Adm", "Yaks Adm"]'::jsonb, 'unless its people asked for help');
select is(pg_temp.match(4)->'tournament', 'null'::jsonb, 'a private tournament shows no name');
select is(pg_temp.match(1)->>'tournament', 'Adm Open', 'a public one does');
select is(
  pg_temp.match(3) - 'matchId' - 'playedAt' - 'teams',
  '{"status": "live", "visibility": "private", "tournament": null, "events": 0, "lastBallAt": null,
    "lock": "active", "help": true, "refused": false, "hidden": false}'::jsonb,
  'the technical details'
);
select is((pg_temp.match(1)->>'events')::int, 2, 'counts its entries');
select is(
  public.admin_list_matches(p_search => 'zebras adm') - 'rows',
  '{"total": 4, "pageSize": 25}'::jsonb,
  'how many there are, for the page numbers'
);
select is(jsonb_array_length(public.admin_list_matches(p_search => 'zebras adm', p_page => 2)->'rows'), 0, 'page 2 is empty');
select throws_ok($$ select public.admin_list_matches(p_problem => 'slow') $$, '22023', null, 'an unknown filter is refused');

-- ─── Tournaments ─────────────────────────────────────────────────────────────
select is(pg_temp.tournaments(p_search => '5a000000'), '2,1', 'every tournament by ID, newest first');
select is(pg_temp.tournaments(p_search => 'adm'), '1', 'by name, but not a private one');
select is(pg_temp.tournaments(p_search => 'adm ravi'), '1', 'by organizer');
select is(pg_temp.tournaments(p_status => 'draft', p_search => '5a000000'), '2', 'by status');
select is(
  pg_temp.tournament(1) - 'tournamentId' - 'createdAt',
  '{"status": "live", "visibility": "public", "startsOn": null, "endsOn": null, "name": "Adm Open",
    "slug": "adm-open", "organizer": "Adm Ravi", "teams": 1, "matches": 1, "finished": 0, "hidden": false}'::jsonb,
  'a public tournament with its counts'
);
select is(
  pg_temp.tournament(2) - 'tournamentId' - 'createdAt' - 'startsOn' - 'endsOn',
  '{"status": "draft", "visibility": "private", "name": null, "slug": null, "organizer": null,
    "teams": 0, "matches": 1, "finished": 0, "hidden": false}'::jsonb,
  'a private one shows no name, link or organizer'
);

-- ─── Only admins ─────────────────────────────────────────────────────────────
select pg_temp.be('b2');
select throws_ok($$ select public.admin_list_matches() $$, '42501', null, 'not for an ordinary user');
select throws_ok($$ select public.admin_list_tournaments() $$, '42501', null, 'neither are tournaments');

select * from finish();
rollback;
