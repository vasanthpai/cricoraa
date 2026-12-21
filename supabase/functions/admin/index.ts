// admin: checks a match's stored score against its balls, and writes it again when it is wrong.
// Also counts Sentry's open errors with a token only the server has, and moves a wrong name's balls to the right player when a match asked for help (ADR 0022).
//
// The logic is `handleAdmin` and `handleMovePlayer` in @cricoraa/sync (tested with Vitest), with the same engine as the
// phones. Whether the caller is an admin is the database's answer, never the request's. The answer
// says only whether the score matches, so a private match stays private (ADR 0021).
//
// `pnpm build:functions` bundles the engine into ../_shared/engine.js before serve/deploy.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleAdmin, handleErrors, handleMovePlayer } from '../_shared/engine.js';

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

/** The API returns at most 1000 rows at a time. */
const PAGE = 1000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST')
    return json({ ok: false, code: 'badRequest', message: 'POST only' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: userData } = await userClient.auth.getUser();
    const userId = userData.user?.id ?? null;
    // Signed out, the question itself is refused: that is a no as well.
    const { data: isAdmin } = userId ? await userClient.rpc('is_platform_admin') : { data: false };

    const store = {
      async load(matchId: string) {
        const { data: match, error } = await service
          .from('matches')
          .select('playing_conditions')
          .eq('id', matchId)
          .maybeSingle();
        if (error) throw error;
        if (!match) return null;
        // The snapshot first: a ball that arrives in between then shows as "behind", and the
        // rebuild refuses to write anything older than the last ball.
        const { data: snapshot, error: snapshotError } = await service
          .from('match_snapshots')
          .select('last_seq, state, result')
          .eq('match_id', matchId)
          .maybeSingle();
        if (snapshotError) throw snapshotError;
        const events: { seq: number; event: unknown }[] = [];
        for (;;) {
          const { data, error: eventsError } = await service
            .from('match_events')
            .select('seq, payload')
            .eq('match_id', matchId)
            .gt('seq', events.at(-1)?.seq ?? -1)
            .order('seq')
            .limit(PAGE);
          if (eventsError) throw eventsError;
          events.push(...data.map((e) => ({ seq: e.seq, event: e.payload })));
          if (data.length < PAGE) break;
        }
        return {
          playingConditions: match.playing_conditions,
          events,
          snapshot: snapshot && {
            lastSeq: snapshot.last_seq,
            state: snapshot.state,
            result: snapshot.result,
          },
        };
      },
      async rebuild(args: { matchId: string; lastSeq: number; state: { result: unknown } }) {
        const { error } = await service.rpc('admin_rebuild_score', {
          p_match_id: args.matchId,
          p_admin_id: userId,
          p_last_seq: args.lastSeq,
          p_state: args.state,
          p_result: args.state.result,
        });
        if (error?.code === 'CR409') return false;
        if (error) throw error;
        return true;
      },
      async move(args: {
        matchId: string;
        deviceId: string;
        outId: string;
        inId: string;
        nextSeq: number;
        state: { result: unknown };
      }) {
        const { error } = await service.rpc('admin_move_player', {
          p_match_id: args.matchId,
          p_admin_id: userId,
          p_device_id: args.deviceId,
          p_out: args.outId,
          p_in: args.inId,
          p_next_seq: args.nextSeq,
          p_state: args.state,
          p_result: args.state.result,
        });
        if (!error) return { kind: 'saved' };
        if (error.code === 'CR409') return { kind: 'stale' };
        if (error.code === '22023' || error.code === '42501') {
          return { kind: 'refused', message: `${error.message}.` };
        }
        throw error;
      },
    };

    const body = await req.json().catch(() => null);
    if (body?.action === 'errors') {
      const settings = {
        token: Deno.env.get('SENTRY_READ_TOKEN'),
        org: Deno.env.get('SENTRY_ORG'),
        project: Deno.env.get('SENTRY_PROJECT'),
        url: Deno.env.get('SENTRY_URL'),
      };
      const reply = await handleErrors(body, isAdmin === true, settings, fetch);
      return json(reply.body, reply.status);
    }
    const handle = body?.action === 'movePlayer' ? handleMovePlayer : handleAdmin;
    const reply = await handle(body, isAdmin === true, store);
    return json(reply.body, reply.status);
  } catch (error) {
    console.error(error);
    return json(
      { ok: false, code: 'serverError', message: 'Something went wrong. Try again.' },
      500,
    );
  }
});
