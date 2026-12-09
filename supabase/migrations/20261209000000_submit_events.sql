-- Scoring from the phone: a scorer lock held by one phone at a time, and an all-or-nothing save
-- of submitted balls with the live snapshot. See docs/adr/0012-scorer-lock.md.

-- The phone holding the lock (a random id the app keeps on the device). Nullable: added first.
alter table public.matches add column scorer_device_id uuid;

-- ─── Scorer lock ─────────────────────────────────────────────────────────────
-- v0.1: only the match creator scores, from one phone at a time. Taking the lock again from the
-- same phone renews it. Another phone gets it once the holder has been silent for 10 minutes,
-- or straight away after the holder releases it.
create function public.take_scorer_lock(p_match_id uuid, p_device_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
  v_until timestamptz := now() + interval '10 minutes';
begin
  if auth.uid() is null then
    raise exception 'Sign in to score this match' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_match.created_by <> auth.uid() then
    raise exception 'Only the person who created this match can score it' using errcode = '42501';
  end if;
  if v_match.scorer_device_id is not null
     and v_match.scorer_device_id <> p_device_id
     and v_match.scorer_lock_expires_at > now() then
    return jsonb_build_object('granted', false, 'expiresAt', v_match.scorer_lock_expires_at);
  end if;
  update public.matches
     set scorer_id = auth.uid(), scorer_device_id = p_device_id, scorer_lock_expires_at = v_until
   where id = p_match_id;
  return jsonb_build_object('granted', true, 'expiresAt', v_until);
end;
$$;

-- Hands scoring over: another phone of the creator can take the lock at once.
create function public.release_scorer_lock(p_match_id uuid, p_device_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set scorer_device_id = null, scorer_lock_expires_at = null
   where id = p_match_id and scorer_device_id = p_device_id and created_by = auth.uid();
  return found;
end;
$$;

revoke execute on function public.take_scorer_lock from public, anon;
revoke execute on function public.release_scorer_lock from public, anon;
grant execute on function public.take_scorer_lock to authenticated;
grant execute on function public.release_scorer_lock to authenticated;

-- ─── Submitting events ───────────────────────────────────────────────────────
-- Called only by the submit-events edge function (service role) after the engine has replayed
-- the match with the new events. One transaction: the events, the snapshot and the lock renewal
-- are written together or not at all. The match row is locked, so two submissions can't both
-- append after the same seq; `p_next_seq` must be the next free seq, which also proves the
-- snapshot was computed from the events now stored.
--
-- Errors: P0002 no match; 42501 this phone doesn't hold the lock; CR409 seq out of order
-- (DETAIL carries the expected seq); 23505 an event's client_id was already used.
create function public.submit_match_events(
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
         status = case when v_result is null then 'live' else 'completed' end
   where id = p_match_id;
  return v_last;
end;
$$;

revoke execute on function public.submit_match_events from public, anon, authenticated;
grant execute on function public.submit_match_events to service_role;
