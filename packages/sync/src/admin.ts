import { replay, type MatchState } from '@cricoraa/engine';
import { parseMatchEvent, parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { z } from 'zod';

/** What the admin panel asks the `admin` edge function to do with one match (ADR 0021). */
export const AdminRequestSchema = z.object({
  action: z.enum(['check', 'rebuild']),
  matchId: z.guid(),
});
export type AdminRequest = z.infer<typeof AdminRequestSchema>;

/** How the stored score compares with the balls. Says nothing about the score itself. */
export type ScoreCheck =
  | { kind: 'noBalls' }
  | { kind: 'matches' }
  /** The snapshot is missing, or stops at an earlier event. */
  | { kind: 'behind'; missing: number }
  /** Same events, another state. `score`: runs, wickets, balls or the result are wrong. */
  | { kind: 'differs'; score: boolean }
  /** The engine can't replay the stored events: a bug for us, and nothing to rebuild from. */
  | { kind: 'broken'; seq: number };

export type AdminResponse =
  | { ok: true; check: ScoreCheck; rebuilt: boolean }
  | {
      ok: false;
      code: 'badRequest' | 'notAdmin' | 'notFound' | 'busy' | 'serverError';
      message: string;
    };

export type StoredSnapshot = { lastSeq: number; state: unknown; result: unknown };

export interface AdminStore {
  /** Null when there is no such match. Events are in `seq` order. */
  load(matchId: string): Promise<{
    playingConditions: unknown;
    events: { seq: number; event: unknown }[];
    snapshot: StoredSnapshot | null;
  } | null>;
  /** admin_rebuild_score. False when a ball arrived since `load`. */
  rebuild(args: { matchId: string; lastSeq: number; state: MatchState }): Promise<boolean>;
}

const STATUS = { badRequest: 400, notAdmin: 403, notFound: 404, busy: 409, serverError: 500 };
const failure = (code: keyof typeof STATUS, message: string) => ({
  status: STATUS[code],
  body: { ok: false, code, message } satisfies AdminResponse,
});

/** JSON with sorted keys: Postgres stores jsonb in its own key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/** The parts of a state that people would call the score. */
function scoreOf(state: unknown): string {
  const { innings, result } = (state ?? {}) as Partial<MatchState>;
  return canonical([
    (Array.isArray(innings) ? innings : []).map((i) => [
      i.battingSide,
      i.runs,
      i.wickets,
      i.legalBalls,
    ]),
    result,
  ]);
}

type Inspection = { check: ScoreCheck; state: MatchState | null; lastSeq: number };

function inspect(loaded: NonNullable<Awaited<ReturnType<AdminStore['load']>>>): Inspection {
  const { events: stored, snapshot } = loaded;
  const lastSeq = stored.at(-1)?.seq ?? -1;
  if (stored.length === 0) return { check: { kind: 'noBalls' }, state: null, lastSeq };
  const broken = (seq: number): Inspection => ({
    check: { kind: 'broken', seq },
    state: null,
    lastSeq,
  });

  const conditions = parsePlayingConditions(loaded.playingConditions);
  const events: MatchEvent[] = [];
  for (const [i, { seq, event }] of stored.entries()) {
    if (seq !== i) return broken(i);
    try {
      events.push(parseMatchEvent(event));
    } catch {
      return broken(seq);
    }
  }
  const replayed = replay(conditions, events);
  if (!replayed.ok) {
    for (let k = 1; k < events.length; k++) {
      if (!replay(conditions, events.slice(0, k)).ok) return broken(k - 1);
    }
    return broken(lastSeq);
  }

  const state = replayed.value;
  const check: ScoreCheck =
    snapshot === null || snapshot.lastSeq !== lastSeq
      ? { kind: 'behind', missing: lastSeq - (snapshot?.lastSeq ?? -1) }
      : canonical(snapshot.state) === canonical(state) &&
          canonical(snapshot.result) === canonical(state.result)
        ? { kind: 'matches' }
        : {
            kind: 'differs',
            score:
              scoreOf(snapshot.state) !== scoreOf(state) ||
              canonical(snapshot.result) !== canonical(state.result),
          };
  return { check, state, lastSeq };
}

/**
 * Check compares the stored score with a replay of the stored balls. Rebuild writes the replayed
 * score when it isn't the stored one. Neither changes a ball, so both are safe to repeat.
 */
export async function handleAdmin(
  body: unknown,
  isAdmin: boolean,
  store: AdminStore,
): Promise<{ status: number; body: AdminResponse }> {
  if (!isAdmin) return failure('notAdmin', 'Only a platform admin can do this.');
  const parsed = AdminRequestSchema.safeParse(body);
  if (!parsed.success) return failure('badRequest', 'Bad request.');
  const { action, matchId } = parsed.data;

  // Balls can arrive while we replay; then start again from what is stored now.
  for (let attempt = 0; attempt < 3; attempt++) {
    const loaded = await store.load(matchId);
    if (!loaded) return failure('notFound', 'Match not found.');
    const { check, state, lastSeq } = inspect(loaded);
    const wrong = check.kind === 'behind' || check.kind === 'differs';
    if (action === 'check' || !wrong || !state) {
      return { status: 200, body: { ok: true, check, rebuilt: false } };
    }
    if (await store.rebuild({ matchId, lastSeq, state })) {
      return { status: 200, body: { ok: true, check: { kind: 'matches' }, rebuilt: true } };
    }
  }
  return failure('busy', 'Balls are arriving right now. Try again in a minute.');
}
