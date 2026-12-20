import { describe, expect, it } from 'vitest';
import { getPreset } from '@cricoraa/schema';
import { handleMovePlayer, type MoveOutcome, type MovePlayerStore } from '../src';

const id = (n: number) => `20000000-0000-0000-0000-00000000000${n}`;
const MATCH = '30000000-0000-0000-0000-000000000001';
const PHONE = '40000000-0000-0000-0000-00000000000a';
const ball = {
  type: 'ball',
  batRuns: 4,
  boundary: true,
  strikerId: id(1),
  nonStrikerId: id(2),
  bowlerId: id(4),
};
const start = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: id(1),
  nonStrikerId: id(2),
  bowlerId: id(4),
};

class FakeStore implements MovePlayerStore {
  events: unknown[] = [start, ball];
  outcomes: MoveOutcome[] = [{ kind: 'saved' }];
  moved: Parameters<MovePlayerStore['move']>[0][] = [];
  async load(matchId: string) {
    if (matchId !== MATCH) return null;
    return {
      playingConditions: { ...getPreset('t5'), playersPerSide: 3 },
      events: this.events.map((event, seq) => ({ seq, event })),
    };
  }
  async move(args: Parameters<MovePlayerStore['move']>[0]) {
    this.moved.push(args);
    return this.outcomes.shift() ?? { kind: 'stale' as const };
  }
}
const ask = (store: FakeStore, change: object = {}, isAdmin = true) =>
  handleMovePlayer(
    {
      action: 'movePlayer',
      matchId: MATCH,
      deviceId: PHONE,
      outId: id(1),
      inId: id(9),
      ...change,
    },
    isAdmin,
    store,
  );

describe('moving a player’s balls', () => {
  it('saves one event after the last, with the state it leads to', async () => {
    const store = new FakeStore();
    expect(await ask(store)).toEqual({ status: 200, body: { ok: true } });
    expect(store.moved[0]).toMatchObject({
      nextSeq: 2,
      state: { innings: [{ runs: 4, batters: { [id(9)]: { runs: 4 } } }] },
    });
  });

  it('is for admins, real matches and whole requests', async () => {
    const store = new FakeStore();
    expect((await ask(store, {}, false)).status).toBe(403);
    expect((await ask(store, { inId: 'x' })).status).toBe(400);
    expect((await ask(store, { matchId: id(1) })).status).toBe(404);
    expect(store.moved).toEqual([]);
  });

  it('writes nothing when the engine refuses, and says why', async () => {
    const store = new FakeStore();
    expect((await ask(store, { inId: id(2) })).body).toEqual({
      ok: false,
      message: 'The right player already took part in this match.',
    });
    expect(store.moved).toEqual([]);
  });

  it('starts again when a ball arrives, and passes on the database’s reason', async () => {
    const store = new FakeStore();
    store.outcomes = [{ kind: 'stale' }, { kind: 'saved' }];
    expect((await ask(store)).status).toBe(200);
    store.outcomes = [{ kind: 'refused', message: 'Not in the squad.' }];
    expect((await ask(store)).body).toEqual({ ok: false, message: 'Not in the squad.' });
    store.outcomes = [];
    expect((await ask(store)).status).toBe(409);
  });
});
