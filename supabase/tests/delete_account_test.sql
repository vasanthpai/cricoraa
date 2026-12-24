-- Deleting an account (ADR 0023). Run with `supabase test db`.
-- Ravi (a1) deletes his account; Maya (b2) stays; Omar (c3) is an admin.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ravi.zq@example.com', '{"full_name":"Ravi Zqtest"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'maya.zq@example.com', '{"full_name":"Maya"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'omar.zq@example.com', '{"full_name":"Omar"}');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000c3');

-- Teams: 1, 2 Ravi's, played in public. 3 never played. 4 never played, but Maya is in its squad.
-- 5 Maya's. 6, 7 Ravi's, only in his private matches.
insert into public.teams (id, name, owner_id)
select ('10000000-0000-0000-0000-00000000000' || n)::uuid, 'Team ' || n,
       case n when 5 then '00000000-0000-0000-0000-0000000000b2'::uuid
         else '00000000-0000-0000-0000-0000000000a1'::uuid end
from generate_series(1, 7) n;
insert into public.team_contacts (team_id, name, phone) values
  ('10000000-0000-0000-0000-000000000001', 'Ravi Zqtest', '99001 12233'),
  ('10000000-0000-0000-0000-000000000005', 'Maya', '99002 00000');

-- Players: 1 Ravi's own record, 2 Maya's (typed in by Ravi), 3 typed in and played in public,
-- 4 typed in, only in a squad that goes, 5 typed in, only in a private match.
insert into public.players (id, name, nickname, role, batting_style, jersey_number, owner_id, profile_id) values
  ('20000000-0000-0000-0000-000000000001', 'Ravi Zqtest', 'Zqtest', 'batter', 'left', 7,
   '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1'),
  ('20000000-0000-0000-0000-000000000002', 'Maya', null, null, null, null,
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2'),
  ('20000000-0000-0000-0000-000000000003', 'Kiran', null, null, null, null, '00000000-0000-0000-0000-0000000000a1', null),
  ('20000000-0000-0000-0000-000000000004', 'Bilal', null, null, null, null, '00000000-0000-0000-0000-0000000000a1', null),
  ('20000000-0000-0000-0000-000000000005', 'Dev', null, null, null, null, '00000000-0000-0000-0000-0000000000a1', null);
insert into public.team_players (team_id, player_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002');

-- Tournaments: 1 public with a match; 2 private, only Ravi's; 3 private with Maya's team;
-- 4 without a match; 5 Maya's.
insert into public.tournaments (id, name, slug, owner_id, playing_conditions, rules, visibility, organizer_name)
select ('30000000-0000-0000-0000-00000000000' || n)::uuid, 'Cup ' || n, 'delete-cup-' || n,
       case n when 5 then '00000000-0000-0000-0000-0000000000b2'::uuid
         else '00000000-0000-0000-0000-0000000000a1'::uuid end,
       '{"playersPerSide":2}', '{"schemaVersion":1}',
       case when n in (2, 3) then 'private' else 'public' end,
       case n when 1 then ' ravi zqtest' when 3 then 'City Club' end
from generate_series(1, 5) n;
insert into public.tournament_teams (tournament_id, team_id) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000007'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000005');
insert into public.stages (id, tournament_id, kind, name) values
  ('31000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'knockout', 'Final');
insert into public.stage_entrants (tournament_id, stage_id, entrant, team_id) values
  ('30000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000002', 1, '10000000-0000-0000-0000-000000000006');

-- Matches: 1 public quick; 2 private quick, only Ravi's; 3 private quick with Maya playing;
-- 4 in the public tournament; 5 in his private one; 6 in the private one with Maya;
-- 7 Maya's, which Ravi scores.
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by, visibility,
  tournament_id, stage_id, status, assigned_scorer_id, scorer_id, scorer_device_id, scorer_lock_expires_at)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid,
       ('10000000-0000-0000-0000-00000000000' || home)::uuid,
       ('10000000-0000-0000-0000-00000000000' || away)::uuid, '{"playersPerSide":2}',
       case n when 7 then '00000000-0000-0000-0000-0000000000b2'::uuid
         else '00000000-0000-0000-0000-0000000000a1'::uuid end,
       case when n in (1, 4, 7) then 'public' else 'private' end,
       case when tour > 0 then ('30000000-0000-0000-0000-00000000000' || tour)::uuid end,
       case when n = 5 then '31000000-0000-0000-0000-000000000002'::uuid end, 'live',
       case n when 7 then '00000000-0000-0000-0000-0000000000a1'::uuid end,
       case n when 7 then '00000000-0000-0000-0000-0000000000a1'::uuid end,
       case n when 7 then '50000000-0000-0000-0000-000000000001'::uuid end,
       case n when 7 then now() + interval '5 minutes' end
from (values (1, 1, 2, 0), (2, 6, 7, 0), (3, 1, 2, 0), (4, 1, 2, 1), (5, 6, 7, 2), (6, 1, 5, 3), (7, 5, 1, 5))
  as m (n, home, away, tour);
insert into public.match_players (match_id, team_id, player_id) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000005'),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, 0, gen_random_uuid(), 'ball', '{}',
       '00000000-0000-0000-0000-0000000000a1'
from generate_series(1, 2) n;
insert into public.match_changes (match_id, kind, before, after, changed_by) values
  ('40000000-0000-0000-0000-000000000001', 'player',
   '{"id":"20000000-0000-0000-0000-000000000003","name":"Kiran"}',
   '{"id":"20000000-0000-0000-0000-000000000001","name":"Ravi Zqtest"}', '00000000-0000-0000-0000-0000000000b2');
insert into public.support_requests (match_id, note, asked_by) values
  ('40000000-0000-0000-0000-000000000001', 'Call Ravi Zqtest', '00000000-0000-0000-0000-0000000000a1');
insert into public.invites (kind, team_id, token_hash, created_by, expires_at) values
  ('squad', '10000000-0000-0000-0000-000000000001', '\x01', '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day'),
  ('squad', '10000000-0000-0000-0000-000000000005', '\x02', '00000000-0000-0000-0000-0000000000b2', now() + interval '1 day');
insert into storage.objects (bucket_id, name) values
  ('images', 'teams/10000000-0000-0000-0000-000000000001/a.png'),
  ('images', 'teams/10000000-0000-0000-0000-000000000003/b.png'),
  ('images', 'tournaments/30000000-0000-0000-0000-000000000002/c.png');

-- ─── Who may call what ───────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$ select public.erase_account('00000000-0000-0000-0000-0000000000a1', false) $$,
  '42501', null, 'nobody erases an account from the app');
select throws_ok($$ select * from public.goes_with_account('00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'or looks at what another account has');
select throws_ok($$ select public.clear_erased_sign_ins() $$, '42501', null, 'or clears the log');
select throws_ok($$ select public.orphan_images() $$, '42501', null, 'or lists files');

-- ─── The preview ─────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(public.account_deletion_preview(), '{
  "isAdmin": false,
  "playerNames": ["Ravi Zqtest"],
  "deleted": {"tournaments": ["Cup 2", "Cup 4"], "teams": ["Team 3", "Team 6", "Team 7"], "matches": 2},
  "left": {
    "tournaments": [
      {"id": "30000000-0000-0000-0000-000000000001", "name": "Cup 1"},
      {"id": "30000000-0000-0000-0000-000000000003", "name": "Cup 3"}],
    "teams": [
      {"id": "10000000-0000-0000-0000-000000000001", "name": "Team 1"},
      {"id": "10000000-0000-0000-0000-000000000002", "name": "Team 2"},
      {"id": "10000000-0000-0000-0000-000000000004", "name": "Team 4"}],
    "matchesToScore": 1}
}'::jsonb, 'the page shows what goes and what stays, by name');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is(public.account_deletion_preview() ->> 'isAdmin', 'true', 'an admin is told');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select public.account_deletion_preview() $$, '42501', null, 'only signed in');

-- ─── Erasing ─────────────────────────────────────────────────────────────────
set local role service_role;
select throws_ok($$ select public.erase_account('00000000-0000-0000-0000-0000000000c3', false) $$,
  '22023', null, 'an admin account is refused');
select lives_ok($$ select public.erase_account('00000000-0000-0000-0000-0000000000a1', false) $$,
  'Ravi''s account is erased');
select lives_ok($$ select public.erase_account('00000000-0000-0000-0000-0000000000a1', false) $$,
  'and again changes nothing');
select results_eq($$ select public.orphan_images() $$,
  $$ values ('teams/10000000-0000-0000-0000-000000000003/b.png'),
            ('tournaments/30000000-0000-0000-0000-000000000002/c.png') $$,
  'pictures of what was deleted can go');
reset role;

select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 0, 'his profile is gone');
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000000a1'), 1, 'the random ID stays');
select results_eq(
  $$ select right(id::text, 1) from public.tournaments where id::text like '30000000-%' order by 1 $$,
  array['1', '3', '5'], 'tournaments: the public one, the shared one and Maya''s stay');
select results_eq(
  $$ select right(id::text, 1) from public.matches where id::text like '40000000-%' order by 1 $$,
  array['1', '3', '4', '6', '7'], 'matches: only the private ones without anyone else go');
select results_eq(
  $$ select right(id::text, 1) from public.teams where id::text like '10000000-%' order by 1 $$,
  array['1', '2', '4', '5'], 'teams: those that played, or have someone else, stay');
select results_eq(
  $$ select right(id::text, 1) from public.players where id::text like '20000000-%' order by 1 $$,
  array['1', '2', '3'], 'players: only those nobody uses any more go');
select is((select count(*)::int from public.match_events where match_id = '40000000-0000-0000-0000-000000000001'), 1, 'a public match keeps its balls');
select is((select count(*)::int from public.match_events where match_id = '40000000-0000-0000-0000-000000000002'), 0, 'a private one only he had goes with its balls');

select results_eq(
  $$ select name, nickname, role, batting_style, jersey_number, profile_id from public.players
     where id = '20000000-0000-0000-0000-000000000001' $$,
  $$ values ('Former player', null::text, null::text, null::text, null::int, null::uuid) $$,
  'his record has no name and no account');
select is((select count(*)::int from public.match_players where player_id = '20000000-0000-0000-0000-000000000001'), 1, 'but still played the match');
select is((select after ->> 'name' from public.match_changes where match_id = '40000000-0000-0000-0000-000000000001'), 'Former player', 'nor is he named in the match''s changes');
select is((select before ->> 'name' from public.match_changes where match_id = '40000000-0000-0000-0000-000000000001'), 'Kiran', 'where others stay');
select is((select name from public.players where id = '20000000-0000-0000-0000-000000000002'), 'Maya', 'someone else''s record that he typed in stays');
select is((select profile_id from public.players where id = '20000000-0000-0000-0000-000000000002'), '00000000-0000-0000-0000-0000000000b2'::uuid, 'and stays theirs');

select results_eq($$ select name from public.team_contacts where team_id::text like '10000000-%' $$, array['Maya'], 'his teams'' contacts go, others'' stay');
select is((select organizer_name from public.tournaments where id = '30000000-0000-0000-0000-000000000001'), null, 'his name as organizer goes');
select is((select organizer_name from public.tournaments where id = '30000000-0000-0000-0000-000000000003'), 'City Club', 'a club''s name stays');
select results_eq(
  $$ select assigned_scorer_id, scorer_id, scorer_device_id, scorer_lock_expires_at from public.matches where id = '40000000-0000-0000-0000-000000000007' $$,
  $$ values (null::uuid, null::uuid, null::uuid, null::timestamptz) $$,
  'the match he scored is free for another scorer');
select is((select count(*)::int from public.support_requests where match_id = '40000000-0000-0000-0000-000000000001'), 0, 'his request for help is closed');
select isnt((select revoked_at from public.invites where token_hash = '\x01'), null, 'his links stop');
select is((select revoked_at from public.invites where token_hash = '\x02'), null, 'other people''s don''t');

-- Nothing about him anywhere in our own tables, whatever tables come later.
create function pg_temp.tables_with(p_text text, p_schema text) returns text language plpgsql as $$
declare
  v_table record;
  v_hit boolean;
  v_found text := '';
begin
  for v_table in select tablename from pg_tables where schemaname = p_schema loop
    execute format('select exists (select 1 from %I.%I t where t::text ilike %L)',
      p_schema, v_table.tablename, '%' || p_text || '%') into v_hit;
    if v_hit then v_found := v_found || v_table.tablename || ' '; end if;
  end loop;
  return v_found;
end;
$$;
select is(pg_temp.tables_with('zqtest', 'public'), '', 'his name is in no table');
select is(pg_temp.tables_with('99001 12233', 'public'), '', 'nor his phone number');
select is(pg_temp.tables_with('ravi.zq@', 'public'), '', 'nor his email');
select is(pg_temp.tables_with('99002 00000', 'public'), 'team_contacts ', 'and the search does find what is there');

-- ─── The sign-in's leftovers ─────────────────────────────────────────────────
insert into auth.audit_log_entries (id, payload) values
  (gen_random_uuid(), '{"action":"login","actor_id":"00000000-0000-0000-0000-0000000000a1","actor_username":"ravi.zq@example.com"}'),
  (gen_random_uuid(), '{"action":"user_deleted","actor_id":"00000000-0000-0000-0000-000000000000","traits":{"user_id":"00000000-0000-0000-0000-0000000000a1","user_email":"ravi.zq@example.com"}}'),
  (gen_random_uuid(), '{"action":"login","actor_id":"00000000-0000-0000-0000-0000000000b2","actor_username":"maya.zq@example.com"}');
insert into auth.flow_state (id, user_id, provider_type, provider_access_token, authentication_method, auth_code, code_challenge, code_challenge_method) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'google', 'token-zqgoogle', 'oauth', 'c', 'c', 's256');
set local role service_role;
select public.clear_erased_sign_ins();
reset role;
select is((select count(*)::int from auth.audit_log_entries where payload::text like '%ravi.zq@%'), 2, 'an account that isn''t erased keeps its log');
update auth.users set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000a1';
set local role service_role;
select public.clear_erased_sign_ins();
reset role;
select is((select count(*)::int from auth.audit_log_entries where payload::text like '%ravi.zq@%'), 0, 'an erased one doesn''t');
select is(pg_temp.tables_with('zqgoogle', 'auth'), '', 'nor Google''s tokens');
select is((select count(*)::int from auth.audit_log_entries where payload::text like '%maya.zq@%'), 1, 'others'' stay');

-- ─── Keeping the name, and the last one to leave ─────────────────────────────
set local role service_role;
select lives_ok($$ select public.erase_account('00000000-0000-0000-0000-0000000000b2', true) $$, 'Maya leaves too');
reset role;
select results_eq(
  $$ select name, profile_id from public.players where id = '20000000-0000-0000-0000-000000000002' $$,
  $$ values ('Maya', null::uuid) $$, 'and keeps her name in the scorecards');
select is((select count(*)::int from public.matches where id = '40000000-0000-0000-0000-000000000007'), 1, 'her public match stays');
select is((select count(*)::int from public.team_contacts where team_id::text like '10000000-%'), 0, 'her contact goes');
select is((select owner_id from public.teams where id = '10000000-0000-0000-0000-000000000005'), '00000000-0000-0000-0000-0000000000b2'::uuid, 'her team stays, for its captain and its results');

-- New references to accounts must be dealt with in erase_account (or in the list of ADR 0023).
select results_eq(
  $$ select c.conrelid::regclass::text || '.' || a.attname::text collate "default"
       from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
      order by 1 $$,
  array['admin_actions.admin_id', 'invites.created_by', 'invites.used_by', 'match_changes.changed_by',
    'match_events.created_by', 'matches.assigned_scorer_id', 'matches.created_by', 'matches.scorer_id',
    'platform_admins.user_id', 'players.owner_id', 'players.profile_id', 'posts.author_id', 'profiles.id',
    'site_settings.updated_by',
    'support_fixes.admin_id', 'support_requests.asked_by', 'teams.owner_id', 'tournaments.owner_id'],
  'every column that points to an account is known');

select * from finish();
rollback;
