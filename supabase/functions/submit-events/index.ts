// submit-events: the only way match events reach the database.
//
// The checks live in @cricoraa/sync (`handleSubmit`, tested with Vitest): the caller must be the
// match creator or its assigned scorer, on the phone holding the scorer lock; resent events are skipped; new events must
// follow the stored ones; the whole match is replayed with the SAME engine the phone runs. The
// events, the snapshot and the lock renewal are then written in one transaction by the
// `submit_match_events` Postgres function.
//
// The engine and @cricoraa/sync are bundled into ../_shared/engine.js by `pnpm build:functions`
// before serve/deploy.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleSubmit } from '../_shared/engine.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST')
    return json({ ok: false, code: 'badRequest', message: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: userData } = await userClient.auth.getUser();
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    // handleSubmit answers 400 for a missing body.
  }

  const store = {
    async loadMatch(matchId: string, userId: string) {
      const { data, error } = await admin
        .from('matches')
        .select(
          'playing_conditions, created_by, assigned_scorer_id, scorer_id, scorer_device_id, scorer_lock_expires_at',
        )
        .eq('id', matchId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      let isSupport = false;
      if (data.created_by !== userId && data.assigned_scorer_id !== userId) {
        const { data: supports, error: supportError } = await admin.rpc('supports_match', {
          p_match_id: matchId,
          p_user_id: userId,
        });
        if (supportError) throw supportError;
        isSupport = supports === true;
      }
      return {
        isSupport,
        playingConditions: data.playing_conditions,
        createdBy: data.created_by,
        assignedScorerId: data.assigned_scorer_id,
        scorerId: data.scorer_id,
        scorerDeviceId: data.scorer_device_id,
        scorerLockExpiresAt: data.scorer_lock_expires_at,
      };
    },
    async loadEvents(matchId: string) {
      const { data, error } = await admin
        .from('match_events')
        .select('seq, client_id, payload')
        .eq('match_id', matchId)
        .order('seq');
      if (error) throw error;
      return data.map((e) => ({ seq: e.seq, clientId: e.client_id, event: e.payload }));
    },
    async save(args: {
      matchId: string;
      userId: string;
      deviceId: string;
      nextSeq: number;
      events: unknown[];
      state: { result: unknown };
    }) {
      const { data, error } = await admin.rpc('submit_match_events', {
        p_match_id: args.matchId,
        p_user_id: args.userId,
        p_device_id: args.deviceId,
        p_next_seq: args.nextSeq,
        p_events: args.events,
        p_state: args.state,
        p_result: args.state.result,
      });
      if (!error) return { ok: true, lastSeq: data as number };
      switch (error.code) {
        case 'CR409':
          return { ok: false, reason: 'outOfOrder', expectedSeq: Number(error.details) };
        case '42501':
          return { ok: false, reason: 'notScorer' };
        case 'P0002':
          return { ok: false, reason: 'notFound' };
        case '23505':
          return { ok: false, reason: 'duplicate' };
        default:
          return { ok: false, reason: 'error', message: error.message };
      }
    },
  };

  try {
    const reply = await handleSubmit(body, userData.user?.id ?? null, store, new Date());
    if (reply.error) console.error(reply.error);
    if (reply.refusal) {
      // For the admin panel's System health. The phone gets its answer even if this fails.
      const { error } = await admin.rpc('record_sync_refusal', {
        p_match_id: reply.refusal.matchId,
        p_reason: reply.refusal.reason,
        p_seq: reply.refusal.seq,
      });
      if (error) console.error(error);
    }
    return json(reply.body, reply.status);
  } catch (error) {
    console.error(error);
    return json(
      { ok: false, code: 'serverError', message: 'Something went wrong. Try again.' },
      500,
    );
  }
});
