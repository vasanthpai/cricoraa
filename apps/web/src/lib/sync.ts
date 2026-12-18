import { MAX_BATCH, type SubmitRequest, type SubmitResponse } from '@cricoraa/sync';
import {
  deviceId,
  holdsLock,
  rememberLock,
  markRejected,
  markSynced,
  markUnsyncedAfter,
  matchesWithUnsynced,
  unsyncedEvents,
  isGone,
  rememberGone,
} from './outbox';

/**
 * Sends the outbox to `submit-events`, in order, and marks events synced only after the server
 * accepts them. Each ball is already saved on the phone before this runs; a failure here never
 * loses a ball, it only delays it. See docs/architecture.md ("Sync").
 */
/** Whose phone holds the scorer lock: another of yours, the match's other scorer, or support. */
export type LockHolder = 'you' | 'scorer' | 'support';

export type SyncState =
  | { kind: 'synced' }
  | { kind: 'syncing'; pending: number }
  /** No signal or the server failed: retrying with backoff. */
  | { kind: 'offline'; pending: number }
  | { kind: 'rejected'; seq: number; message: string }
  /** The server holds different events: this match was scored on another phone. */
  | { kind: 'conflict'; message: string }
  /** Another phone is scoring; it was last heard from at `lastSeenAt` (ISO time, if known). */
  | { kind: 'lockHeld'; pending: number; lastSeenAt: string | null; holder: LockHolder }
  /** This phone handed scoring over; scoring here again takes the lock back if it is free. */
  | { kind: 'handedOver' }
  | { kind: 'signedOut'; pending: number }
  /** The server has no such match (deleted or reset). The balls stay on this phone. */
  | { kind: 'gone'; pending: number }
  | { kind: 'error'; pending: number; message: string };

export interface SyncTransport {
  /** Throws when the request didn't reach the server or its reply couldn't be read. */
  submit(request: SubmitRequest): Promise<SubmitResponse>;
  /** Takes or renews the scorer lock for this phone. Throws when offline. */
  takeLock(
    matchId: string,
    deviceId: string,
    force?: boolean,
  ): Promise<{ granted: boolean; lastSeenAt?: string | null; holder?: LockHolder }>;
  /** Gives the lock up so the creator's other phone can take it at once. Throws when offline. */
  releaseLock(matchId: string, deviceId: string): Promise<boolean>;
}

export type SyncOptions = {
  transport: SyncTransport;
  now?: () => number;
  /** Runs `retry` later; returns a cancel function. */
  schedule?: (retry: () => void, ms: number) => () => void;
  /**
   * Told when the server's reply leaves a match stuck (refused, conflict, gone or an error).
   * Not told again for a problem the phone already knew about, such as at the next app start.
   */
  onProblem?: (matchId: string, state: SyncState) => void;
};

/** Whether this phone may open the scoring pad for a match. */
export type Claim =
  /** `continuing`: this phone was already the scoring phone, so its own copy is current. */
  | { kind: 'granted'; continuing: boolean }
  /** Another phone is scoring: hand over from it, or take over on purpose. */
  | { kind: 'held'; lastSeenAt: string | null; holder: LockHolder }
  /** No signal and this phone wasn't the scoring phone: it can't know who is scoring. */
  | { kind: 'unknown' }
  /** Not the match creator, or no such match. */
  | { kind: 'notAllowed' };

export const MAX_BACKOFF_MS = 60_000;
export const backoff = (attempt: number) => Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);

export function createSync({
  transport,
  now = Date.now,
  schedule = (retry, ms) => {
    const timer = setTimeout(retry, ms);
    return () => clearTimeout(timer);
  },
  onProblem,
}: SyncOptions) {
  const states = new Map<string, SyncState>();
  const listeners = new Set<() => void>();
  const running = new Map<string, Promise<SyncState>>();
  const again = new Set<string>();
  const attempts = new Map<string, number>();
  const retries = new Map<string, () => void>();

  const set = (matchId: string, state: SyncState) => {
    states.set(matchId, state);
    listeners.forEach((listener) => listener());
    return state;
  };

  const retryLater = (matchId: string) => {
    const attempt = attempts.get(matchId) ?? 0;
    attempts.set(matchId, attempt + 1);
    retries.get(matchId)?.();
    retries.set(
      matchId,
      schedule(() => {
        retries.delete(matchId);
        void sync(matchId);
      }, backoff(attempt)),
    );
  };

  /** A problem the server just told us about, reported once per change. */
  const problem = (matchId: string, state: SyncState) => {
    if (states.get(matchId)?.kind !== state.kind) onProblem?.(matchId, state);
    return set(matchId, state);
  };

  async function run(matchId: string): Promise<SyncState> {
    const phone = await deviceId();
    let triedLock = false;
    let resends = 0;
    for (;;) {
      const rows = await unsyncedEvents(matchId);
      if (rows.length > 0 && (await isGone(matchId))) {
        return set(matchId, { kind: 'gone', pending: rows.length });
      }
      const rejected = rows.find((row) => row.rejection);
      if (rejected) {
        return set(matchId, {
          kind: 'rejected',
          seq: rejected.seq,
          message: rejected.rejection!,
        });
      }
      if (rows.length === 0) {
        attempts.delete(matchId);
        return set(matchId, { kind: 'synced' });
      }
      set(matchId, { kind: 'syncing', pending: rows.length });

      const batch = rows.slice(0, MAX_BATCH);
      let reply: SubmitResponse;
      try {
        reply = await transport.submit({
          matchId,
          deviceId: phone,
          events: batch.map((row) => ({ clientId: row.clientId, seq: row.seq, event: row.event })),
        });
      } catch {
        retryLater(matchId);
        return set(matchId, { kind: 'offline', pending: rows.length });
      }

      if (reply.ok) {
        attempts.delete(matchId);
        await markSynced(matchId, reply.lastSeq, now());
        continue;
      }
      switch (reply.code) {
        case 'outOfOrder': {
          const serverLast = reply.lastSeq ?? -1;
          // The server lost events this phone thought were sent: send them again (once or
          // twice, never in a loop). Otherwise the server holds other events at these numbers.
          if (serverLast < batch[0]!.seq - 1 && resends < 2) {
            resends += 1;
            await markUnsyncedAfter(matchId, serverLast);
            continue;
          }
          return problem(matchId, {
            kind: 'conflict',
            message: 'This match was scored on another phone. Its balls differ from this one’s.',
          });
        }
        case 'rejected': {
          const seq = reply.seq ?? batch[0]!.seq;
          await markRejected(matchId, seq, reply.message);
          return problem(matchId, { kind: 'rejected', seq, message: reply.message });
        }
        case 'notScorer': {
          // Renews this phone's own lock (it lapses after a long offline spell). Another phone
          // that took over keeps it: this phone is then shut out.
          let lastSeenAt: string | null = null;
          let holder: LockHolder = 'you';
          if (!triedLock) {
            triedLock = true;
            try {
              const lock = await transport.takeLock(matchId, phone);
              if (lock.granted) continue;
              lastSeenAt = lock.lastSeenAt ?? null;
              holder = lock.holder ?? 'you';
            } catch (error) {
              if (!isNotAllowed(error)) {
                retryLater(matchId);
                return set(matchId, { kind: 'offline', pending: rows.length });
              }
              // No longer this account's to score: the help ended, or the scorer was changed.
              holder = 'scorer';
            }
          }
          await rememberLock(matchId, false);
          return set(matchId, { kind: 'lockHeld', pending: rows.length, lastSeenAt, holder });
        }
        case 'notSignedIn':
          return set(matchId, { kind: 'signedOut', pending: rows.length });
        case 'notFound':
          await rememberGone(matchId);
          return problem(matchId, { kind: 'gone', pending: rows.length });
        case 'badRequest':
          return problem(matchId, { kind: 'error', pending: rows.length, message: reply.message });
        case 'serverError':
          retryLater(matchId);
          return set(matchId, { kind: 'offline', pending: rows.length });
      }
    }
  }

  /** Sends what is waiting for one match. Calls while it runs are folded into one more pass. */
  async function sync(matchId: string): Promise<SyncState> {
    const current = running.get(matchId);
    if (current) {
      again.add(matchId);
      return current;
    }
    const pass = (async () => {
      let state = await run(matchId);
      while (again.delete(matchId)) state = await run(matchId);
      return state;
    })().finally(() => running.delete(matchId));
    running.set(matchId, pass);
    return pass;
  }

  return {
    sync,
    /**
     * Asks to be the scoring phone. `force` takes scoring over from another phone (only when
     * the scorer has confirmed that phone is off or lost). Offline, only the phone that was
     * scoring may carry on.
     */
    async claim(matchId: string, force = false): Promise<Claim> {
      const continuing = await holdsLock(matchId);
      let lock: Awaited<ReturnType<SyncTransport['takeLock']>>;
      try {
        lock = await transport.takeLock(matchId, await deviceId(), force);
      } catch (error) {
        if (isNotAllowed(error)) return { kind: 'notAllowed' };
        return continuing ? { kind: 'granted', continuing } : { kind: 'unknown' };
      }
      await rememberLock(matchId, lock.granted);
      if (!lock.granted) {
        return {
          kind: 'held',
          lastSeenAt: lock.lastSeenAt ?? null,
          holder: lock.holder ?? 'you',
        };
      }
      states.delete(matchId);
      return { kind: 'granted', continuing };
    },
    /** Every match with events waiting (app start, back online). Retries start now. */
    async syncAll(): Promise<void> {
      for (const matchId of await matchesWithUnsynced()) {
        retries.get(matchId)?.();
        retries.delete(matchId);
        attempts.delete(matchId);
        void sync(matchId);
      }
    },
    /**
     * Hands scoring to the creator's other phone: sends what is waiting, then gives up the lock.
     * Returns the problem, if any.
     */
    async handOver(matchId: string): Promise<string | null> {
      const state = await sync(matchId);
      if (state.kind !== 'synced') {
        return 'Some balls haven’t reached the server yet. Hand over once they have synced.';
      }
      try {
        await transport.releaseLock(matchId, await deviceId());
      } catch {
        return 'No connection. Try again when you have signal.';
      }
      await rememberLock(matchId, false);
      set(matchId, { kind: 'handedOver' });
      return null;
    },
    /** Forget this match's state (its events were replaced from the server). */
    reset(matchId: string) {
      states.delete(matchId);
      attempts.delete(matchId);
      listeners.forEach((listener) => listener());
    },
    state: (matchId: string): SyncState | undefined => states.get(matchId),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type Sync = ReturnType<typeof createSync>;

/** The transport's way of saying "never yours": not the creator, or no such match. */
export class NotAllowedError extends Error {}
const isNotAllowed = (error: unknown) => error instanceof NotAllowedError;
