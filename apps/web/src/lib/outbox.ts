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

class CricoraaDb extends Dexie {
  outbox!: Table<OutboxEvent, string>;

  constructor() {
    super('cricoraa');
    this.version(1).stores({
      outbox: 'clientId, [matchId+seq], syncedAt',
    });
  }
}

export const db = new CricoraaDb();

/** Scored events not yet accepted by the server (Dexie indexes skip nulls, so filter). */
export function countUnsynced(): Promise<number> {
  return db.outbox.filter((e) => e.syncedAt === null).count();
}
