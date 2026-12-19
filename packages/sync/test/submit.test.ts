import { describe, expect, it } from 'vitest';
import { getPreset } from '@cricoraa/schema';
import {
  handleSubmit,
  type OutgoingEvent,
  type SaveOutcome,
  type StoredEvent,
  type StoredMatch,
  type SubmitStore,
} from '../src';

const MATCH = '30000000-0000-0000-0000-000000000001';
const CREATOR = '00000000-0000-0000-0000-0000000000a1';
const OTHER = '00000000-0000-0000-0000-0000000000b2';
const PHONE_A = '40000000-0000-0000-0000-00000000000a';
const PHONE_B = '40000000-0000-0000-0000-00000000000b';
const NOW = new Date('2026-12-09T10:00:00Z');
const LATER = '2026-12-09T10:10:00Z';

const clientId = (n: number) => `50000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const conditions = { ...getPreset('t5'), playersPerSide: 3 };

const scored: unknown[] = [
  {
    type: 'inningsStart',
    battingSide: 'home',
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
  },
  { type: 'ball', batRuns: 1, strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' },
  { type: 'ball', batRuns: 4, boundary: true, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
  { type: 'undo' },
];
const outgoing = (from: number, to: number): OutgoingEvent[] =>
  scored
    .slice(from, to)
    .map((event, i) => ({ clientId: clientId(from + i), seq: from + i, event }));

/** An in-memory database that behaves like submit_match_events. */
class FakeStore implements SubmitStore {
  match: StoredMatch | null = {
    playingConditions: conditions,
    createdBy: CREATOR,
    scorerId: CREATOR,
    scorerDeviceId: PHONE_A,
    scorerLockExpiresAt: LATER,
  };
  events: StoredEvent[] = [];
  snapshot: unknown = null;
  /** Something else commits between our read and our write. */
  raceWith: OutgoingEvent[] | null = null;

  async loadMatch() {
    return this.match;
  }
  async loadEvents() {
    return [...this.events];
  }
  async save(args: Parameters<SubmitStore['save']>[0]): Promise<SaveOutcome> {
    if (this.raceWith) {
      this.events.push(...this.raceWith);
      this.raceWith = null;
    }
    const next = this.events.length;
    if (args.nextSeq !== next) return { ok: false, reason: 'outOfOrder', expectedSeq: next };
    if (args.events.some((e) => this.events.some((s) => s.clientId === e.clientId))) {
      return { ok: false, reason: 'duplicate' };
    }
    this.events.push(...args.events);
    this.snapshot = args.state;
    return { ok: true, lastSeq: this.events.length - 1 };
  }
}

const submit = (store: FakeStore, events: OutgoingEvent[], user = CREATOR, deviceId = PHONE_A) =>
  handleSubmit({ matchId: MATCH, deviceId, events }, user, store, NOW);

describe('submit-events', () => {
  it('stores new events and the replayed snapshot', async () => {
    const store = new FakeStore();
    const r = await submit(store, outgoing(0, 3));
    expect(r).toEqual({ status: 200, body: { ok: true, lastSeq: 2 } });
    expect(store.events.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(store.snapshot).toMatchObject({ innings: [{ runs: 5 }] });
  });

  it('continues from what is stored, including an undo', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 3));
    const r = await submit(store, outgoing(3, 4));
    expect(r.body).toEqual({ ok: true, lastSeq: 3 });
    expect(store.snapshot).toMatchObject({ innings: [{ runs: 1 }] });
  });

  it('treats a resent batch as already done', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 3));
    const r = await submit(store, outgoing(0, 3));
    expect(r).toEqual({ status: 200, body: { ok: true, lastSeq: 2, duplicate: true } });
    expect(store.events).toHaveLength(3);
  });

  it('skips the stored part of a batch that overlaps', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 2));
    const r = await submit(store, outgoing(0, 4));
    expect(r.body).toEqual({ ok: true, lastSeq: 3 });
    expect(store.events).toHaveLength(4);
  });

  it('asks the phone to resend from the server’s last event after a gap', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 1));
    const r = await submit(store, outgoing(2, 4));
    expect(r).toMatchObject({ status: 409, body: { ok: false, code: 'outOfOrder', lastSeq: 0 } });
    expect(store.events).toHaveLength(1);
  });

  it('says out of order when another submission commits first', async () => {
    const store = new FakeStore();
    store.raceWith = outgoing(0, 1);
    const r = await submit(store, outgoing(0, 2));
    expect(r).toMatchObject({ status: 409, body: { code: 'outOfOrder', lastSeq: 0 } });
  });

  it('rejects an event the engine refuses, naming it, and stores nothing', async () => {
    const store = new FakeStore();
    const badBall = {
      clientId: clientId(2),
      seq: 2,
      event: { type: 'ball', batRuns: 1, strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' },
    };
    const r = await submit(store, [...outgoing(0, 2), badBall]);
    expect(r).toMatchObject({ status: 422, body: { code: 'rejected', seq: 2 } });
    expect(store.events).toHaveLength(0);
  });

  it('rejects something that is not an event', async () => {
    const store = new FakeStore();
    const r = await submit(store, [{ clientId: clientId(0), seq: 0, event: { type: 'teleport' } }]);
    expect(r).toMatchObject({ status: 422, body: { code: 'rejected', seq: 0 } });
  });

  it('checks the request shape and batch size', async () => {
    const store = new FakeStore();
    expect((await handleSubmit({ matchId: 'x' }, CREATOR, store, NOW)).status).toBe(400);
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      clientId: clientId(i),
      seq: i,
      event: { type: 'undo' },
    }));
    expect((await submit(store, tooMany)).status).toBe(400);
  });

  it('needs a signed-in user', async () => {
    const r = await handleSubmit({}, null, new FakeStore(), NOW);
    expect(r).toMatchObject({ status: 401, body: { code: 'notSignedIn' } });
  });

  it('only lets the match creator score', async () => {
    const r = await submit(new FakeStore(), outgoing(0, 1), OTHER);
    expect(r).toMatchObject({ status: 403, body: { code: 'notScorer' } });
  });

  it('lets the scorer the organizer assigned score, on the phone holding the lock', async () => {
    const store = new FakeStore();
    store.match = { ...store.match!, assignedScorerId: OTHER, scorerId: OTHER };
    const r = await submit(store, outgoing(0, 2), OTHER);
    expect(r.body).toEqual({ ok: true, lastSeq: 1 });
  });

  it('accepts support that was asked in, only with the lock', async () => {
    const store = new FakeStore();
    store.match = { ...store.match!, isSupport: true };
    expect((await submit(store, outgoing(0, 1), OTHER)).status).toBe(403);
    store.match.scorerId = OTHER;
    const r = await submit(store, outgoing(0, 2), OTHER);
    expect(r.body).toEqual({ ok: true, lastSeq: 1 });
  });

  it('an assigned scorer still needs the lock', async () => {
    const store = new FakeStore();
    store.match = { ...store.match!, assignedScorerId: OTHER };
    const r = await submit(store, outgoing(0, 1), OTHER);
    expect(r.body).toMatchObject({
      code: 'notScorer',
      message: 'This phone does not hold the scorer lock.',
    });
  });

  it('refuses a phone that does not hold the lock, and an expired lock', async () => {
    const store = new FakeStore();
    expect((await submit(store, outgoing(0, 1), CREATOR, PHONE_B)).status).toBe(403);
    store.match!.scorerLockExpiresAt = '2026-12-09T09:59:59Z';
    expect((await submit(store, outgoing(0, 1))).body).toMatchObject({
      code: 'notScorer',
      message: 'This phone does not hold the scorer lock.',
    });
  });

  it('accepts the other phone after it takes the lock over', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 2));
    store.match!.scorerDeviceId = PHONE_B;
    const r = await submit(store, outgoing(2, 3), CREATOR, PHONE_B);
    expect(r.body).toEqual({ ok: true, lastSeq: 2 });
  });

  describe('what the admin panel hears about', () => {
    it('a refused ball, with its number', async () => {
      const store = new FakeStore();
      await submit(store, outgoing(0, 2));
      const bad = { clientId: clientId(9), seq: 2, event: { type: 'nonsense' } };
      expect((await submit(store, [bad])).refusal).toEqual({
        matchId: MATCH,
        reason: 'rejected',
        seq: 2,
      });
    });

    it('a gap, with the number the phone sent', async () => {
      const r = await submit(new FakeStore(), outgoing(1, 3));
      expect(r.refusal).toMatchObject({ reason: 'outOfOrder', seq: 1 });
    });

    it('another phone holding the lock, but not this phone’s own lapsed one', async () => {
      const store = new FakeStore();
      const r = await submit(store, outgoing(0, 1), CREATOR, PHONE_B);
      expect(r.refusal).toMatchObject({ reason: 'lockHeld', seq: 0 });
      store.match!.scorerLockExpiresAt = '2026-12-09T09:59:59Z';
      expect((await submit(store, outgoing(0, 1))).refusal).toBeUndefined();
      store.match!.scorerDeviceId = null;
      expect((await submit(store, outgoing(0, 1), CREATOR, PHONE_B)).refusal).toBeUndefined();
    });

    it('a crash, which the phone is told to retry', async () => {
      const store = new FakeStore();
      store.loadEvents = () => Promise.reject(new Error('database is down'));
      const r = await submit(store, outgoing(0, 1));
      expect(r).toMatchObject({
        status: 500,
        refusal: { reason: 'serverError', seq: 0 },
        error: new Error('database is down'),
      });
      expect(JSON.stringify(r.body)).not.toContain('database');
    });

    it('nothing from strangers', async () => {
      const r = await submit(new FakeStore(), outgoing(0, 1), OTHER);
      expect(r.status).toBe(403);
      expect(r.refusal).toBeUndefined();
    });
  });

  it('a phone can’t replace a player: the playing XI has to change with it', async () => {
    const store = new FakeStore();
    await submit(store, outgoing(0, 2));
    const event = { type: 'replacePlayer', playerId: 'h1', byId: 'h9' };
    const r = await submit(store, [{ clientId: clientId(8), seq: 2, event }]);
    expect(r.body).toMatchObject({ code: 'rejected', seq: 2 });
    expect(store.events).toHaveLength(2);
  });

  it('reports a missing match', async () => {
    const store = new FakeStore();
    store.match = null;
    expect((await submit(store, outgoing(0, 1))).status).toBe(404);
  });
});
