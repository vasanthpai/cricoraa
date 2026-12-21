import Dexie, { type Table } from 'dexie';
import type { MatchEvent } from '@cricoraa/schema';

/**
 * Offline outbox: every scored event is written here FIRST, then synced to the
 * `submit-events` edge function (lib/sync.ts). `clientId` is the idempotency key; `seq` numbers
 * a match's events from 0 in the order they were scored, as the server stores them.
 */
export interface OutboxEvent {
  clientId: string;
  matchId: string;
  seq: number;
  event: MatchEvent;
  createdAt: number;
  syncedAt: number | null;
  /** The server refused this event (the engine's reason); sync stops at it. */
  rejection?: string | null;
}

/** Small values kept on the phone, such as this phone's id for the scorer lock. */
export interface Setting {
  key: string;
  value: string;
}

/** A match's setup (rules, teams, XIs) kept on the phone, so scoring works without signal. */
export interface CachedMatch {
  matchId: string;
  match: unknown;
  savedAt: number;
}

class CricoraaDb extends Dexie {
  outbox!: Table<OutboxEvent, string>;
  matches!: Table<CachedMatch, string>;
  settings!: Table<Setting, string>;

  constructor() {
    super('cricoraa');
    this.version(1).stores({
      outbox: 'clientId, [matchId+seq], syncedAt',
    });
    this.version(2).stores({
      matches: 'matchId',
    });
    this.version(3).stores({
      settings: 'key',
    });
  }
}

export const db = new CricoraaDb();

/** Scored events not yet accepted by the server (Dexie indexes skip nulls, so filter). */
export function countUnsynced(): Promise<number> {
  return db.outbox.filter((e) => e.syncedAt === null).count();
}

/** A match's events in the order they were scored. */
export async function loadEvents(matchId: string): Promise<MatchEvent[]> {
  const rows = await db.outbox
    .where('[matchId+seq]')
    .between([matchId, Dexie.minKey], [matchId, Dexie.maxKey])
    .toArray();
  return rows.map((row) => row.event);
}

/**
 * Saves one scored event before anything else happens to it. `seq` follows the events already
 * stored for the match, inside one transaction so two quick taps can't share a number.
 */
export async function appendEvent(matchId: string, event: MatchEvent): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    const seq = await db.outbox
      .where('[matchId+seq]')
      .between([matchId, Dexie.minKey], [matchId, Dexie.maxKey])
      .count();
    await db.outbox.add({
      clientId: crypto.randomUUID(),
      matchId,
      seq,
      event,
      createdAt: Date.now(),
      syncedAt: null,
    });
  });
}

/** This phone's id for the scorer lock: made once, kept with the outbox. */
export async function deviceId(): Promise<string> {
  return db.transaction('rw', db.settings, async () => {
    const saved = await db.settings.get('deviceId');
    if (saved) return saved.value;
    const value = crypto.randomUUID();
    await db.settings.put({ key: 'deviceId', value });
    return value;
  });
}

const matchRange = (matchId: string) =>
  db.outbox.where('[matchId+seq]').between([matchId, Dexie.minKey], [matchId, Dexie.maxKey]);

/** A match's events the server hasn't accepted yet, in order. */
export async function unsyncedEvents(matchId: string): Promise<OutboxEvent[]> {
  return (await matchRange(matchId).toArray()).filter((row) => row.syncedAt === null);
}

/** Matches with events still to send. */
export async function matchesWithUnsynced(): Promise<string[]> {
  const rows = await db.outbox.filter((row) => row.syncedAt === null).toArray();
  return [...new Set(rows.map((row) => row.matchId))];
}

/** The server holds every event up to `lastSeq`. */
export async function markSynced(matchId: string, lastSeq: number, at: number): Promise<void> {
  await matchRange(matchId)
    .filter((row) => row.seq <= lastSeq && row.syncedAt === null)
    .modify({ syncedAt: at });
}

/** The server has nothing after `lastSeq`: send those events again. */
export async function markUnsyncedAfter(matchId: string, lastSeq: number): Promise<void> {
  await matchRange(matchId)
    .filter((row) => row.seq > lastSeq)
    .modify({ syncedAt: null });
}

export async function markRejected(matchId: string, seq: number, reason: string): Promise<void> {
  await matchRange(matchId)
    .filter((row) => row.seq === seq)
    .modify({ rejection: reason });
}

/**
 * Makes the server's events this phone's copy of the match (a new phone, or after a conflict).
 * Only the phone's cache changes: the server's log is untouched.
 */
export async function replaceWithServerEvents(
  matchId: string,
  rows: { seq: number; clientId: string; event: MatchEvent }[],
  at: number,
): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    await matchRange(matchId).delete();
    await db.outbox.bulkAdd(
      rows.map((row) => ({ ...row, matchId, createdAt: at, syncedAt: at, rejection: null })),
    );
  });
}

/**
 * The server has more than this phone, such as a fix by support: take its events, unless
 * something scored here is still waiting to be sent. Returns whether it did.
 */
export async function adoptNewerEvents(
  matchId: string,
  rows: { seq: number; clientId: string; event: MatchEvent }[],
  at: number,
): Promise<boolean> {
  return db.transaction('rw', db.outbox, async () => {
    const held = await matchRange(matchId).toArray();
    if (rows.length <= held.length || held.some((row) => row.syncedAt === null)) return false;
    await replaceWithServerEvents(matchId, rows, at);
    return true;
  });
}

/** Removes a match from this phone: support is done with it, and it isn't theirs to keep. */
export async function forgetMatch(matchId: string): Promise<void> {
  await db.transaction('rw', db.outbox, db.matches, db.settings, async () => {
    await matchRange(matchId).delete();
    await db.matches.delete(matchId);
    await db.settings.bulkDelete([lockKey(matchId), goneKey(matchId)]);
  });
}

/** Empties this phone: the account is deleted, and its balls and matches go with it. */
export async function forgetEverything(): Promise<void> {
  await db.transaction('rw', db.outbox, db.matches, db.settings, async () => {
    await Promise.all([db.outbox.clear(), db.matches.clear(), db.settings.clear()]);
  });
}

/** Matches with events on this phone. */
export async function matchIdsOnPhone(): Promise<string[]> {
  const keys = (await db.outbox.orderBy('[matchId+seq]').keys()) as unknown as [string, number][];
  return [...new Set(keys.map(([matchId]) => matchId))];
}

/** Whether this phone was the scoring phone for a match when it last heard from the server. */
const lockKey = (matchId: string) => `lock:${matchId}`;
export async function holdsLock(matchId: string): Promise<boolean> {
  return (await db.settings.get(lockKey(matchId)))?.value === 'held';
}
export async function rememberLock(matchId: string, held: boolean): Promise<void> {
  if (held) await db.settings.put({ key: lockKey(matchId), value: 'held' });
  else await db.settings.delete(lockKey(matchId));
}

/**
 * The server said it has no such match (deleted, or from a database that was reset). Its balls
 * stay on the phone, but there is nowhere to send them, so sync stops asking.
 */
const goneKey = (matchId: string) => `gone:${matchId}`;
export async function isGone(matchId: string): Promise<boolean> {
  return (await db.settings.get(goneKey(matchId))) !== undefined;
}
export async function rememberGone(matchId: string): Promise<void> {
  await db.settings.put({ key: goneKey(matchId), value: 'notFound' });
}
