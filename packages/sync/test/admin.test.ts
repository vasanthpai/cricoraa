import { describe, expect, it } from 'vitest';
import { replay, type MatchState } from '@cricoraa/engine';
import { getPreset, parseMatchEvent } from '@cricoraa/schema';
import { handleAdmin, type AdminStore, type StoredSnapshot } from '../src';

const MATCH = '30000000-0000-0000-0000-000000000001';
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
];
const stateAfter = (n: number): MatchState => {
  const r = replay(
    conditions,
    scored.slice(0, n).map((e) => parseMatchEvent(e)),
  );
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
/** As Postgres gives jsonb back: other key order, no undefined. */
const reordered = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(reordered)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .reverse()
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, reordered(v)]),
        )
      : value;

class FakeStore implements AdminStore {
  events = [...scored];
  snapshot: StoredSnapshot | null = {
    lastSeq: 2,
    state: reordered(stateAfter(3)),
    result: null,
  };
  writes = 0;
  /** Balls that arrive between our read and our write. */
  arriving: unknown[][] = [];

  async load(matchId: string) {
    if (matchId !== MATCH) return null;
    return {
      playingConditions: conditions,
      events: this.events.map((event, seq) => ({ seq, event })),
      snapshot: this.snapshot,
    };
  }
  async rebuild({ lastSeq, state }: Parameters<AdminStore['rebuild']>[0]) {
    this.events.push(...(this.arriving.shift() ?? []));
    if (lastSeq !== this.events.length - 1) return false;
    this.writes += 1;
    this.snapshot = { lastSeq, state: reordered(state), result: state.result };
    return true;
  }
}

const ask = (store: FakeStore, action = 'check', isAdmin = true, matchId = MATCH) =>
  handleAdmin({ action, matchId }, isAdmin, store);

describe('admin check and rebuild', () => {
  it('only for admins, only for a real match', async () => {
    expect((await ask(new FakeStore(), 'rebuild', false)).status).toBe(403);
    expect((await ask(new FakeStore(), 'delete')).status).toBe(400);
    const other = '30000000-0000-0000-0000-000000000002';
    expect((await ask(new FakeStore(), 'check', true, other)).status).toBe(404);
  });

  it('a right score is left alone, whatever order the database keeps its keys in', async () => {
    const store = new FakeStore();
    const right = { ok: true, check: { kind: 'matches' }, rebuilt: false };
    expect((await ask(store)).body).toEqual(right);
    expect((await ask(store, 'rebuild')).body).toEqual(right);
    expect(store.writes).toBe(0);
  });

  it('a damaged score is found and comes back the same', async () => {
    const store = new FakeStore();
    const good = store.snapshot;
    const damaged = structuredClone(good!);
    (damaged.state as MatchState).innings[0]!.runs = 999;
    store.snapshot = damaged;
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'differs', score: true } });
    expect(store.writes).toBe(0);
    expect((await ask(store, 'rebuild')).body).toEqual({
      ok: true,
      check: { kind: 'matches' },
      rebuilt: true,
    });
    expect(store.snapshot).toEqual(good);
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'matches' } });
  });

  it('tells a detail an older version stored differently from a wrong score', async () => {
    const store = new FakeStore();
    delete (store.snapshot!.state as Partial<MatchState>).pendingPenalties;
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'differs', score: false } });
  });

  it('a wrong result counts as a wrong score', async () => {
    const store = new FakeStore();
    store.snapshot!.result = { kind: 'tie' };
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'differs', score: true } });
  });

  it('counts the balls a snapshot misses, and makes one that is gone', async () => {
    const store = new FakeStore();
    store.snapshot = { lastSeq: 1, state: stateAfter(2), result: null };
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'behind', missing: 1 } });
    store.snapshot = null;
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'behind', missing: 3 } });
    await ask(store, 'rebuild');
    expect(store.snapshot).toMatchObject({ lastSeq: 2 });
  });

  it('starts again when a ball arrives, and gives up politely when they keep coming', async () => {
    const ball = { type: 'undo' };
    const store = new FakeStore();
    store.snapshot = null;
    store.arriving = [[ball]];
    expect((await ask(store, 'rebuild')).body).toMatchObject({ rebuilt: true });
    expect(store.snapshot).toMatchObject({ lastSeq: 3 });

    const busy = new FakeStore();
    busy.snapshot = null;
    busy.arriving = [[ball], [scored[2]], [ball]];
    expect(await ask(busy, 'rebuild')).toMatchObject({ status: 409, body: { code: 'busy' } });
    expect(busy.snapshot).toBeNull();
  });

  it('names the first event that can’t be replayed and writes nothing', async () => {
    const store = new FakeStore();
    // The bowler can't also be batting.
    store.events[1] = { ...(scored[1] as object), strikerId: 'a1' };
    expect((await ask(store, 'rebuild')).body).toEqual({
      ok: true,
      check: { kind: 'broken', seq: 1 },
      rebuilt: false,
    });
    store.events[2] = { type: 'nonsense' };
    store.events[1] = scored[1];
    expect((await ask(store)).body).toMatchObject({ check: { kind: 'broken', seq: 2 } });
    expect(store.writes).toBe(0);
  });

  it('a match without balls has nothing to check', async () => {
    const store = new FakeStore();
    store.events = [];
    expect((await ask(store, 'rebuild')).body).toMatchObject({ check: { kind: 'noBalls' } });
  });
});
