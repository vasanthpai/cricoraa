-- Switching scoring phones is deliberate (ADR 0012, revised): the lock passes to another phone
-- only by a hand-over (release) or an explicit take-over (p_force), never because it went quiet.
-- Old two-argument calls (named p_match_id, p_device_id) still work through the default.
drop function public.take_scorer_lock(uuid, uuid);

create function public.take_scorer_lock(
  p_match_id uuid,
  p_device_id uuid,
  p_force boolean default false
)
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
     and not p_force then
    -- The holder renews the lock on every sync, so it was last heard from 10 minutes before
    -- the lock's expiry.
    return jsonb_build_object(
      'granted', false,
      'lastSeenAt', v_match.scorer_lock_expires_at - interval '10 minutes'
    );
  end if;
  update public.matches
     set scorer_id = auth.uid(), scorer_device_id = p_device_id, scorer_lock_expires_at = v_until
   where id = p_match_id;
  return jsonb_build_object('granted', true, 'expiresAt', v_until);
end;
$$;

revoke execute on function public.take_scorer_lock from public, anon;
grant execute on function public.take_scorer_lock to authenticated;
