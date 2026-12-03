// submit-events: the only way match events reach the database.
//
// 1. Authenticate the caller and check they hold the match's scorer lock.
// 2. Load the match's Playing Conditions and existing events.
// 3. Append the new events (idempotent on client_id) and replay everything with the SAME engine
//    the scorer's phone runs. Reject the batch if the engine rejects any event.
// 4. Store the events and the new snapshot (viewers receive it through Realtime).
//
// The engine is bundled into ../_shared/engine.js by `pnpm build:functions` before serve/deploy.
// Status: skeleton for v0.1 week 4 — add tests and a transaction (Postgres RPC) before shipping.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseMatchEvent, parsePlayingConditions, replay } from '../_shared/engine.js';

interface IncomingEvent {
  clientId: string;
  seq: number;
  event: unknown;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: userData } = await userClient.auth.getUser();
  const user = userData.user;
  if (!user) return json({ error: 'Not signed in' }, 401);

  const body = (await req.json()) as { matchId: string; events: IncomingEvent[] };
  if (!body?.matchId || !Array.isArray(body.events) || body.events.length === 0) {
    return json({ error: 'matchId and events are required' }, 400);
  }

  const { data: match, error: matchError } = await admin
    .from('matches')
    .select('id, playing_conditions, scorer_id, scorer_lock_expires_at')
    .eq('id', body.matchId)
    .single();
  if (matchError || !match) return json({ error: 'Match not found' }, 404);

  const lockValid =
    match.scorer_id === user.id &&
    (!match.scorer_lock_expires_at || new Date(match.scorer_lock_expires_at) > new Date());
  if (!lockValid) return json({ error: 'You do not hold the scorer lock for this match' }, 403);

  const { data: existing, error: eventsError } = await admin
    .from('match_events')
    .select('seq, client_id, payload')
    .eq('match_id', body.matchId)
    .order('seq');
  if (eventsError) return json({ error: eventsError.message }, 500);

  const known = new Set(existing.map((e) => e.client_id));
  const fresh = body.events.filter((e) => !known.has(e.clientId)).sort((a, b) => a.seq - b.seq);
  const lastSeq = existing.at(-1)?.seq ?? 0;
  if (fresh.length === 0) return json({ ok: true, lastSeq, duplicate: true });
  if (fresh[0]!.seq !== lastSeq + 1) {
    return json({ error: `Expected seq ${lastSeq + 1}, got ${fresh[0]!.seq}` }, 409);
  }

  let conditions;
  let parsed;
  try {
    conditions = parsePlayingConditions(match.playing_conditions);
    parsed = fresh.map((e) => parseMatchEvent(e.event));
  } catch (err) {
    return json({ error: 'Invalid event or conditions', detail: String(err) }, 422);
  }

  const all = [...existing.map((e) => parseMatchEvent(e.payload)), ...parsed];
  const result = replay(conditions, all);
  if (!result.ok) return json({ error: result.error }, 422);

  // TODO(v0.1 week 4): move both writes into one Postgres function so they commit atomically.
  const { error: insertError } = await admin.from('match_events').insert(
    fresh.map((e, i) => ({
      match_id: body.matchId,
      seq: e.seq,
      client_id: e.clientId,
      type: parsed[i]!.type,
      payload: parsed[i],
      created_by: user.id,
    })),
  );
  if (insertError) return json({ error: insertError.message }, 409);

  const newLastSeq = fresh.at(-1)!.seq;
  const { error: snapshotError } = await admin.from('match_snapshots').upsert({
    match_id: body.matchId,
    state: result.value,
    last_seq: newLastSeq,
    result: result.value.result,
    updated_at: new Date().toISOString(),
  });
  if (snapshotError) return json({ error: snapshotError.message }, 500);

  return json({ ok: true, lastSeq: newLastSeq, result: result.value.result });
});
