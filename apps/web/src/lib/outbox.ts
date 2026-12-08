import Dexie, { type Table } from 'dexie';
import type { MatchEvent } from '@cricoraa/schema';

/**
 * Offline outbox: every scored event is written here FIRST, then synced to the
 * `submit-events` edge function. `clientId` is the idempotency key.
 * Sync logic arrives in v0.1 week 4 (see docs/roadmap.md).
 */
export interface OutboxEvent {
  clientId: string;
  matchId: string;
  seq: number;
  event: MatchEvent;
  createdAt: number;
  syncedAt: number | null;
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

  constructor() {
    super('cricoraa');
    this.version(1).stores({
      outbox: 'clientId, [matchId+seq], syncedAt',
    });
    this.version(2).stores({
      matches: 'matchId',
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
