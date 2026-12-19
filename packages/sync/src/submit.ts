import { replay, type MatchState } from '@cricoraa/engine';
import { parseMatchEvent, parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import {
  STATUS,
  SubmitRequestSchema,
  type OutgoingEvent,
  type SubmitRequest,
  type SubmitErrorCode,
  type SubmitResponse,
} from './protocol';

/** The match as the submit logic needs it. */
export type StoredMatch = {
  playingConditions: unknown;
  createdBy: string;
  /** A scorer the organizer sent a link to (fixtures only); they score as the creator does. */
  assignedScorerId?: string | null;
  /** The caller is an admin the match's people asked for help, and gave a reason (ADR 0021). */
  isSupport?: boolean;
  scorerId: string | null;
  scorerDeviceId: string | null;
  /** ISO time. */
  scorerLockExpiresAt: string | null;
};

export type StoredEvent = { seq: number; clientId: string; event: unknown };

export type SaveOutcome =
  | { ok: true; lastSeq: number }
  | { ok: false; reason: 'outOfOrder'; expectedSeq: number }
  | { ok: false; reason: 'notScorer' | 'notFound' | 'duplicate' }
  | { ok: false; reason: 'error'; message: string };

/** The database, as `submit-events` uses it (Supabase in Deno, a fake in tests). */
export interface SubmitStore {
  loadMatch(matchId: string, userId: string): Promise<StoredMatch | null>;
  loadEvents(matchId: string): Promise<StoredEvent[]>;
  /** One transaction: the events, the snapshot and the lock renewal (submit_match_events). */
  save(args: {
    matchId: string;
    userId: string;
    deviceId: string;
    nextSeq: number;
    events: OutgoingEvent[];
    state: MatchState;
  }): Promise<SaveOutcome>;
}

/** Why someone who may score a match was refused, kept for the admin panel (`sync_refusals`). */
export type Refusal = {
  matchId: string;
  reason: 'rejected' | 'outOfOrder' | 'lockHeld' | 'badRequest' | 'serverError';
  seq: number;
};

export type SubmitReply = {
  status: number;
  body: SubmitResponse;
  /** Set only for the match's own scorers: a stranger can't fill the admin's list. */
  refusal?: Refusal;
  /** What was thrown, for the server's log. */
  error?: unknown;
};

const reply = (body: SubmitResponse): SubmitReply => ({
  status: body.ok ? 200 : STATUS[body.code],
  body,
});
const failure = (
  code: SubmitErrorCode,
  message: string,
  extra: { lastSeq?: number; seq?: number } = {},
) => reply({ ok: false, code, message, ...extra });

/**
 * Checks and stores a batch of events: the caller must be the match creator on the phone that
 * holds the scorer lock; events already stored (same clientId) are skipped; the rest must follow
 * the stored ones without a gap; the whole match must replay with the SAME engine the phone runs.
 */
export async function handleSubmit(
  body: unknown,
  userId: string | null,
  store: SubmitStore,
  now: Date,
): Promise<SubmitReply> {
  if (!userId) return failure('notSignedIn', 'Sign in to score.');
  const parsed = SubmitRequestSchema.safeParse(body);
  if (!parsed.success)
    return failure('badRequest', parsed.error.issues[0]?.message ?? 'Bad request');
  const { matchId, deviceId, events } = parsed.data;

  const match = await store.loadMatch(matchId, userId);
  if (!match) return failure('notFound', 'Match not found.');
  if (match.createdBy !== userId && match.assignedScorerId !== userId && !match.isSupport) {
    return failure(
      'notScorer',
      'Only the person who created this match, or its scorer, can score it.',
    );
  }

  let answer: SubmitReply;
  try {
    answer = await storeEvents(parsed.data, userId, match, store, now);
  } catch (error) {
    answer = { ...failure('serverError', 'Something went wrong. Try again.'), error };
  }
  if (answer.body.ok) return answer;
  const { code, seq = Math.min(...events.map((e) => e.seq)) } = answer.body;
  switch (code) {
    case 'notScorer':
      // A lock that lapsed while this phone was offline is renewed by the phone itself. Only
      // another phone holding it is worth knowing about.
      return match.scorerDeviceId !== null && match.scorerDeviceId !== deviceId
        ? { ...answer, refusal: { matchId, reason: 'lockHeld', seq } }
        : answer;
    case 'rejected':
    case 'outOfOrder':
    case 'badRequest':
    case 'serverError':
      return { ...answer, refusal: { matchId, reason: code, seq } };
    default:
      return answer;
  }
}

async function storeEvents(
  { matchId, deviceId, events }: SubmitRequest,
  userId: string,
  match: StoredMatch,
  store: SubmitStore,
  now: Date,
): Promise<SubmitReply> {
  const lockHeld =
    match.scorerId === userId &&
    match.scorerDeviceId === deviceId &&
    match.scorerLockExpiresAt !== null &&
    new Date(match.scorerLockExpiresAt) > now;
  if (!lockHeld) return failure('notScorer', 'This phone does not hold the scorer lock.');

  const stored = await store.loadEvents(matchId);
  const lastSeq = stored.at(-1)?.seq ?? -1;
  const known = new Set(stored.map((e) => e.clientId));
  const fresh = events.filter((e) => !known.has(e.clientId)).sort((a, b) => a.seq - b.seq);
  if (fresh.length === 0) return reply({ ok: true, lastSeq, duplicate: true });
  if (fresh[0]!.seq !== lastSeq + 1) {
    return failure('outOfOrder', `Expected seq ${lastSeq + 1}, got ${fresh[0]!.seq}.`, { lastSeq });
  }
  for (const [i, e] of fresh.entries()) {
    if (e.seq !== fresh[0]!.seq + i)
      return failure('badRequest', 'Events must have consecutive seq numbers.');
  }

  let conditions;
  try {
    conditions = parsePlayingConditions(match.playingConditions);
  } catch {
    return failure('serverError', 'The match rules can’t be read.');
  }
  const previous = stored.map((e) => parseMatchEvent(e.event));
  const incoming: MatchEvent[] = [];
  for (const e of fresh) {
    try {
      incoming.push(parseMatchEvent(e.event));
    } catch {
      return failure('rejected', `Event ${e.seq} is not a valid event.`, { seq: e.seq });
    }
    // The playing XI has to change with it, so only the server writes it (movePlayer).
    if (incoming.at(-1)!.type === 'replacePlayer') {
      return failure('rejected', 'A player is replaced by support, not by a phone.', {
        seq: e.seq,
      });
    }
  }

  const result = replay(conditions, [...previous, ...incoming]);
  if (!result.ok) {
    // Find the first new event the engine refuses, so the phone can show which one.
    for (let k = 1; k <= incoming.length; k++) {
      const partial = replay(conditions, [...previous, ...incoming.slice(0, k)]);
      if (!partial.ok) {
        return failure('rejected', partial.error.message, { seq: fresh[k - 1]!.seq });
      }
    }
    return failure('rejected', result.error.message);
  }

  const saved = await store.save({
    matchId,
    userId,
    deviceId,
    nextSeq: lastSeq + 1,
    events: fresh.map((e, i) => ({ ...e, event: incoming[i] })),
    state: result.value,
  });
  if (saved.ok) return reply({ ok: true, lastSeq: saved.lastSeq });
  switch (saved.reason) {
    case 'outOfOrder':
      return failure('outOfOrder', 'Another submission got there first.', {
        lastSeq: saved.expectedSeq - 1,
      });
    case 'notScorer':
      return failure('notScorer', 'This phone does not hold the scorer lock.');
    case 'notFound':
      return failure('notFound', 'Match not found.');
    case 'duplicate':
      return failure('outOfOrder', 'Another submission got there first.', { lastSeq });
    case 'error':
      return failure('serverError', saved.message);
  }
}
