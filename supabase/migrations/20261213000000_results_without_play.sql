-- Results recorded without play (walkover, forfeit, awarded, abandoned before the toss) go
-- through submit_match_events like any other event. Undoing one must leave the fixture ready to
-- start again, so a fixture with no toss and no result goes back to 'scheduled', not 'live'.
-- Only the status changes from 20261209000000_submit_events.sql.
create or replace function public.submit_match_events(
  p_match_id uuid,
  p_user_id uuid,
  p_device_id uuid,
  p_next_seq int,
  p_events jsonb,
  p_state jsonb,
  p_result jsonb default null
)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_next int;
  v_last int;
  v_result jsonb := nullif(p_result, 'null'::jsonb);
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_match.scorer_id is distinct from p_user_id
     or v_match.scorer_device_id is distinct from p_device_id
     or v_match.scorer_lock_expires_at is null
     or v_match.scorer_lock_expires_at <= now() then
    raise exception 'This phone does not hold the scorer lock' using errcode = '42501';
  end if;

  select coalesce(max(seq) + 1, 0) into v_next from public.match_events where match_id = p_match_id;
  if v_next <> p_next_seq then
    raise exception 'Expected seq %, got %', v_next, p_next_seq
      using errcode = 'CR409', detail = v_next::text;
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 then
    raise exception 'No events to submit' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) with ordinality as e(value, n)
     where (e.value ->> 'seq')::int <> p_next_seq + e.n - 1
  ) then
    raise exception 'Events must have consecutive seq numbers from %', p_next_seq
      using errcode = '22023';
  end if;

  insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
  select p_match_id, (e.value ->> 'seq')::int, (e.value ->> 'clientId')::uuid,
         e.value -> 'event' ->> 'type', e.value -> 'event', p_user_id
    from jsonb_array_elements(p_events) as e(value);
  v_last := p_next_seq + jsonb_array_length(p_events) - 1;

  insert into public.match_snapshots (match_id, state, last_seq, result, updated_at)
  values (p_match_id, p_state, v_last, v_result, now())
  on conflict (match_id) do update
     set state = excluded.state, last_seq = excluded.last_seq,
         result = excluded.result, updated_at = excluded.updated_at;

  update public.matches
     set scorer_lock_expires_at = now() + interval '10 minutes',
         status = case
           when v_result is not null then 'completed'
           when v_match.tournament_id is not null and v_match.toss is null then 'scheduled'
           else 'live'
         end
   where id = p_match_id;
  return v_last;
end;
$$;

-- Events are never deleted: a fixture with any (a walkover recorded and then undone) stays,
-- even though it has no toss.
drop policy "matches: creator removes unstarted fixture" on public.matches;
create policy "matches: creator removes unstarted fixture" on public.matches
  for delete using (
    created_by = auth.uid() and tournament_id is not null and toss is null
    and status = 'scheduled'
    and not exists (select 1 from public.match_events e where e.match_id = matches.id)
  );
