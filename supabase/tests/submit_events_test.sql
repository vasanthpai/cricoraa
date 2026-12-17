-- Scorer lock and submit_match_events. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'scorer@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Home', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000002', 'Away', '00000000-0000-0000-0000-0000000000a1');
insert into public.matches (id, home_team_id, away_team_id, playing_conditions, created_by) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000002', '{}', '00000000-0000-0000-0000-0000000000a1');

-- Phone A and phone B of the creator.
create function pg_temp.take(device text) returns jsonb language sql as $$
  select public.take_scorer_lock('30000000-0000-0000-0000-000000000001', device::uuid)
$$;
create function pg_temp.submit(device text, next_seq int, events jsonb) returns int
language sql as $$
  select public.submit_match_events(
    '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
    device::uuid, next_seq, events, '{"innings":[]}', null)
$$;

-- ─── Lock ────────────────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select pg_temp.take('40000000-0000-0000-0000-00000000000a') $$,
  '42501', 'Only the person who created this match, or its scorer, can score it',
  'someone else cannot take the lock'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000a') ->> 'granted', 'true',
  'the creator takes the lock on phone A'
);
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000a') ->> 'granted', 'true',
  'phone A can renew it'
);
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000b') ->> 'granted', 'false',
  'phone B cannot take it while phone A holds it'
);
select ok(
  public.release_scorer_lock('30000000-0000-0000-0000-000000000001',
                             '40000000-0000-0000-0000-00000000000a'),
  'phone A hands over'
);
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000b') ->> 'granted', 'true',
  'phone B takes it straight after the handover'
);

-- A quiet phone keeps the lock: switching is a hand-over or a deliberate take-over.
reset role;
update public.matches set scorer_lock_expires_at = now() - interval '1 minute';
set local role authenticated;
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000a') ->> 'granted', 'false',
  'phone A does not get the lock just because phone B went quiet'
);
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000a') ->> 'lastSeenAt',
  to_jsonb(now() - interval '11 minutes') #>> '{}',
  'it is told when phone B was last heard from'
);
select is(
  public.take_scorer_lock('30000000-0000-0000-0000-000000000001',
                          '40000000-0000-0000-0000-00000000000a', true) ->> 'granted', 'true',
  'phone A takes over on purpose'
);
select is(
  pg_temp.take('40000000-0000-0000-0000-00000000000b') ->> 'granted', 'false',
  'phone B is then shut out until it is handed scoring back'
);

select throws_ok(
  $$ select pg_temp.submit('40000000-0000-0000-0000-00000000000a', 0,
       '[{"seq":0,"clientId":"50000000-0000-0000-0000-000000000000","event":{"type":"undo"}}]') $$,
  '42501', null, 'signed-in users cannot call submit_match_events'
);
select throws_ok(
  $$ insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
     values ('30000000-0000-0000-0000-000000000001', 0, gen_random_uuid(), 'ball', '{}',
             '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'signed-in users cannot write events directly'
);

-- ─── Submit (as the edge function) ───────────────────────────────────────────
set local role service_role;
select is(
  pg_temp.submit('40000000-0000-0000-0000-00000000000a', 0,
    '[{"seq":0,"clientId":"50000000-0000-0000-0000-000000000000","event":{"type":"inningsStart"}},
      {"seq":1,"clientId":"50000000-0000-0000-0000-000000000001","event":{"type":"ball"}}]'),
  1, 'events are saved and the last seq returned'
);
select results_eq(
  $$ select seq, type from public.match_events order by seq $$,
  $$ values (0, 'inningsStart'), (1, 'ball') $$,
  'events are stored in order with their type'
);
select results_eq(
  $$ select last_seq, status from public.match_snapshots s
       join public.matches m on m.id = s.match_id $$,
  $$ values (1, 'live') $$,
  'the snapshot is written with the events and the match is live'
);
select throws_ok(
  $$ select pg_temp.submit('40000000-0000-0000-0000-00000000000a', 1,
       '[{"seq":1,"clientId":"50000000-0000-0000-0000-000000000009","event":{"type":"ball"}}]') $$,
  'CR409', 'Expected seq 2, got 1', 'a stale seq is refused'
);
select throws_ok(
  $$ select pg_temp.submit('40000000-0000-0000-0000-00000000000a', 2,
       '[{"seq":2,"clientId":"50000000-0000-0000-0000-000000000001","event":{"type":"ball"}}]') $$,
  '23505', null, 'a client id cannot be used twice'
);
select throws_ok(
  $$ select pg_temp.submit('40000000-0000-0000-0000-00000000000a', 2,
       '[{"seq":2,"clientId":"50000000-0000-0000-0000-000000000002","event":{"type":"ball"}},
         {"seq":4,"clientId":"50000000-0000-0000-0000-000000000003","event":{"type":"ball"}}]') $$,
  '22023', 'Events must have consecutive seq numbers from 2', 'a gap inside the batch is refused'
);
select is(
  (select count(*)::int from public.match_events), 2,
  'a refused batch writes nothing'
);
select throws_ok(
  $$ select pg_temp.submit('40000000-0000-0000-0000-00000000000b', 2,
       '[{"seq":2,"clientId":"50000000-0000-0000-0000-000000000002","event":{"type":"ball"}}]') $$,
  '42501', 'This phone does not hold the scorer lock', 'a phone without the lock is refused'
);

select is(
  public.submit_match_events(
    '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
    '40000000-0000-0000-0000-00000000000a', 2,
    '[{"seq":2,"clientId":"50000000-0000-0000-0000-000000000002","event":{"type":"ball"}}]',
    '{"innings":[]}', '{"kind":"tie"}'),
  2, 'the last events can carry the result'
);
select results_eq(
  $$ select s.result ->> 'kind', m.status from public.match_snapshots s
       join public.matches m on m.id = s.match_id $$,
  $$ values ('tie', 'completed') $$,
  'a result completes the match'
);

select * from finish();
rollback;
