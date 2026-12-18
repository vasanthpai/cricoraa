import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPreset, parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import {
  handleSubmit,
  type SaveOutcome,
  type StoredEvent,
  type StoredMatch,
  type SubmitRequest,
  type SubmitStore,
} from '@cricoraa/sync';
import {
  adoptNewerEvents,
  appendEvent,
  db,
  deviceId,
  forgetMatch,
  loadEvents,
  markSynced,
  matchIdsOnPhone,
  replaceWithServerEvents,
  unsyncedEvents,
} from './outbox';
import { backoff, createSync, NotAllowedError, type SyncTransport } from './sync';

const MATCH = '30000000-0000-0000-0000-000000000001';
const USER = '00000000-0000-0000-0000-0000000000a1';
const OTHER_PHONE = '40000000-0000-0000-0000-00000000000b';
const NOW = new Date('2026-12-09T10:00:00Z');

const inputs: MatchEventInput[] = [
  {
    type: 'inningsStart',
    battingSide: 'home',
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
  },
  { type: 'ball', batRuns: 1, strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' },
  { type: 'ball', batRuns: 4, boundary: true, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
  { type: 'ball', batRuns: 0, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
];
const score = async (list: MatchEventInput[] = inputs) => {
  for (const input of list) await appendEvent(MATCH, parseMatchEvent(input));
};

/** submit-events with an in-memory database, using the real checks from @cricoraa/sync. */
class FakeServer implements SubmitStore {
  match: StoredMatch = {
    playingConditions: { ...getPreset('t5'), playersPerSide: 3 },
    createdBy: USER,
    scorerId: USER,
    scorerDeviceId: null,
    scorerLockExpiresAt: null,
  };
  events: StoredEvent[] = [];
  snapshot: unknown = null;
  async loadMatch(): Promise<StoredMatch | null> {
    return this.match;
  }
  async loadEvents() {
    return [...this.events];
  }
  async save(args: Parameters<SubmitStore['save']>[0]): Promise<SaveOutcome> {
    if (args.nextSeq !== this.events.length) {
      return { ok: false, reason: 'outOfOrder', expectedSeq: this.events.length };
    }
    this.events.push(...args.events);
    this.snapshot = args.state;
    return { ok: true, lastSeq: this.events.length - 1 };
  }
  /** Like take_scorer_lock: free, already this phone's, or taken over on purpose. */
  takeLock(device: string, force = false) {
    const held = this.match.scorerDeviceId !== null && this.match.scorerDeviceId !== device;
    if (held && !force) return { granted: false, lastSeenAt: '2026-12-09T09:55:00Z' };
    this.match.scorerDeviceId = device;
    this.match.scorerLockExpiresAt = '2026-12-09T10:10:00Z';
    return { granted: true };
  }
}

/** The network between phone and server: can be down, or lose the reply after the server acted. */
function network(server: FakeServer) {
  const net = {
    down: false,
    loseNextReply: false,
    requests: [] as SubmitRequest[],
    transport: {
      async submit(request) {
        if (net.down) throw new TypeError('Failed to fetch');
        net.requests.push(request);
        const reply = await handleSubmit(request, USER, server, NOW);
        if (net.loseNextReply) {
          net.loseNextReply = false;
          throw new TypeError('Network connection lost');
        }
        return reply.body;
      },
      async takeLock(_matchId, device, force) {
        if (net.down) throw new TypeError('Failed to fetch');
        return server.takeLock(device, force);
      },
      async releaseLock(_matchId, device) {
        if (net.down) throw new TypeError('Failed to fetch');
        if (server.match.scorerDeviceId !== device) return false;
        server.match.scorerDeviceId = null;
        server.match.scorerLockExpiresAt = null;
        return true;
      },
    } satisfies SyncTransport,
  };
  return net;
}

/** Retries are collected instead of waiting, so a test can run them. */
function manualTimers() {
  const timers = { delays: [] as number[], pending: [] as (() => void)[] };
  return {
    timers,
    schedule: (retry: () => void, ms: number) => {
      timers.delays.push(ms);
      timers.pending.push(retry);
      return () => {
        timers.pending = timers.pending.filter((r) => r !== retry);
      };
    },
  };
}

const unsynced = async () => (await db.outbox.toArray()).filter((r) => r.syncedAt === null).length;

let server: FakeServer;
let net: ReturnType<typeof network>;

beforeEach(async () => {
  await Promise.all([db.outbox.clear(), db.settings.clear()]);
  server = new FakeServer();
  net = network(server);
});

describe('sync', () => {
  it('takes the lock, sends the outbox in order and marks it synced after the server accepts', async () => {
    await score();
    const sync = createSync({ transport: net.transport });
    expect(await sync.claim(MATCH)).toEqual({ kind: 'granted', continuing: false });
    expect(await sync.sync(MATCH)).toEqual({ kind: 'synced' });
    expect(server.match.scorerDeviceId).toBe(await deviceId());
    expect(server.events.map((e) => e.seq)).toEqual([0, 1, 2, 3]);
    expect(server.snapshot).toMatchObject({ innings: [{ runs: 5 }] });
    expect(await unsynced()).toBe(0);
  });

  it('keeps the same phone id', async () => {
    expect(await deviceId()).toBe(await deviceId());
  });

  it('offline: keeps every ball, retries with a growing wait, sends when back online', async () => {
    await score();
    const { timers, schedule } = manualTimers();
    const sync = createSync({ transport: net.transport, schedule });
    server.takeLock(await deviceId());
    net.down = true;
    expect(await sync.sync(MATCH)).toEqual({ kind: 'offline', pending: 4 });
    timers.pending.shift()!();
    await vi.waitFor(() => expect(timers.delays).toEqual([1000, 2000]));
    expect(await unsynced()).toBe(4);

    net.down = false;
    await sync.syncAll();
    await vi.waitFor(() => expect(sync.state(MATCH)).toEqual({ kind: 'synced' }));
    expect(server.events).toHaveLength(4);
    expect(backoff(10)).toBe(60_000);
  });

  it('flaky: a reply lost after the server saved the balls is harmless when resent', async () => {
    await score();
    server.takeLock(await deviceId());
    const { timers, schedule } = manualTimers();
    const sync = createSync({ transport: net.transport, schedule });
    net.loseNextReply = true;
    expect((await sync.sync(MATCH)).kind).toBe('offline');
    expect(server.events).toHaveLength(4);
    expect(await unsynced()).toBe(4);

    timers.pending.shift()!();
    await vi.waitFor(() => expect(sync.state(MATCH)).toEqual({ kind: 'synced' }));
    expect(server.events).toHaveLength(4);
  });

  it('sends the balls scored while a sync was running in one more pass', async () => {
    await score(inputs.slice(0, 2));
    server.takeLock(await deviceId());
    const sync = createSync({ transport: net.transport });
    const first = sync.sync(MATCH);
    await score(inputs.slice(2));
    const second = sync.sync(MATCH);
    expect(await first).toEqual({ kind: 'synced' });
    expect(await second).toEqual({ kind: 'synced' });
    expect(server.events).toHaveLength(4);
  });

  it('sends a long outbox in batches', async () => {
    await score(Array.from({ length: 250 }, () => ({ type: 'undo' }) as MatchEventInput));
    server.takeLock(await deviceId());
    const sync = createSync({ transport: net.transport });
    expect(await sync.sync(MATCH)).toEqual({ kind: 'synced' });
    expect(net.requests.map((r) => r.events.length)).toEqual([200, 50]);
  });

  it('resends what the server lost', async () => {
    await score();
    await markSynced(MATCH, 1, 1);
    server.takeLock(await deviceId());
    const sync = createSync({ transport: net.transport });
    expect(await sync.sync(MATCH)).toEqual({ kind: 'synced' });
    expect(server.events.map((e) => e.seq)).toEqual([0, 1, 2, 3]);
  });

  it('stops on a conflict when the server holds other balls', async () => {
    server.events = [{ seq: 0, clientId: crypto.randomUUID(), event: parseMatchEvent(inputs[0]!) }];
    await score();
    server.takeLock(await deviceId());
    const sync = createSync({ transport: net.transport });
    expect((await sync.sync(MATCH)).kind).toBe('conflict');
    expect(await unsynced()).toBe(4);
  });

  it('marks a refused ball and stops there', async () => {
    await score([
      inputs[0]!,
      // Recorded with the wrong striker: the engine refuses it.
      { type: 'ball', batRuns: 1, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
      inputs[1]!,
    ]);
    server.takeLock(await deviceId());
    const sync = createSync({ transport: net.transport });
    const state = await sync.sync(MATCH);
    expect(state).toMatchObject({ kind: 'rejected', seq: 1 });
    expect((await db.outbox.toArray()).find((r) => r.seq === 1)!.rejection).toMatch(/faced by h2/);
    expect(server.events).toHaveLength(0);

    net.requests = [];
    expect((await sync.sync(MATCH)).kind).toBe('rejected');
    expect(net.requests).toHaveLength(0);
  });

  it('reports a problem once when sync gets stuck, not on every retry', async () => {
    await score([
      inputs[0]!,
      { type: 'ball', batRuns: 1, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
    ]);
    server.takeLock(await deviceId());
    const problems: [string, string][] = [];
    const sync = createSync({
      transport: net.transport,
      onProblem: (matchId, state) => problems.push([matchId, state.kind]),
    });
    await sync.sync(MATCH);
    await sync.sync(MATCH);
    expect(problems).toEqual([[MATCH, 'rejected']]);
  });

  it('a match the server no longer has: keeps the balls, stops asking, reports it once', async () => {
    await score();
    server.loadMatch = async () => null;
    const problems: string[] = [];
    const onProblem = (_: string, state: { kind: string }) => problems.push(state.kind);
    const sync = createSync({ transport: net.transport, onProblem });
    expect(await sync.sync(MATCH)).toEqual({ kind: 'gone', pending: inputs.length });
    expect(problems).toEqual(['gone']);

    // Later, and after the app is opened again: no more requests and no more reports.
    net.requests = [];
    expect((await sync.sync(MATCH)).kind).toBe('gone');
    const reopened = createSync({ transport: net.transport, onProblem });
    await reopened.syncAll();
    expect((await reopened.sync(MATCH)).kind).toBe('gone');
    expect(net.requests).toHaveLength(0);
    expect(problems).toEqual(['gone']);
    expect(await db.outbox.count()).toBe(inputs.length);
  });

  it('a refused ball is reported when the server refuses it, not again at every app start', async () => {
    await score([
      inputs[0]!,
      { type: 'ball', batRuns: 1, strikerId: 'h2', nonStrikerId: 'h1', bowlerId: 'a1' },
    ]);
    server.takeLock(await deviceId());
    const problems: string[] = [];
    const onProblem = (_: string, state: { kind: string }) => problems.push(state.kind);
    await createSync({ transport: net.transport, onProblem }).sync(MATCH);
    const reopened = createSync({ transport: net.transport, onProblem });
    expect((await reopened.sync(MATCH)).kind).toBe('rejected');
    expect(problems).toEqual(['rejected']);
  });

  it('renews its own lock after a long offline spell', async () => {
    await score();
    server.takeLock(await deviceId());
    server.match.scorerLockExpiresAt = '2026-12-09T09:00:00Z';
    const sync = createSync({ transport: net.transport });
    expect(await sync.sync(MATCH)).toEqual({ kind: 'synced' });
  });

  it('keeps another phone out while one is scoring, even when it has gone quiet', async () => {
    server.match.scorerDeviceId = OTHER_PHONE;
    server.match.scorerLockExpiresAt = '2026-12-09T09:00:00Z';
    const sync = createSync({ transport: net.transport });
    expect(await sync.claim(MATCH)).toEqual({
      kind: 'held',
      lastSeenAt: '2026-12-09T09:55:00Z',
      holder: 'you',
    });
    expect(server.match.scorerDeviceId).toBe(OTHER_PHONE);
  });

  it('takes over on purpose, starting from the server’s events', async () => {
    server.match.scorerDeviceId = OTHER_PHONE;
    const sync = createSync({ transport: net.transport });
    expect(await sync.claim(MATCH, true)).toEqual({ kind: 'granted', continuing: false });
    expect(server.match.scorerDeviceId).toBe(await deviceId());
    // Next time this phone opens the match it is the scoring phone already.
    expect(await sync.claim(MATCH)).toEqual({ kind: 'granted', continuing: true });
  });

  it('a phone that was taken over is shut out and forgets it was scoring', async () => {
    await score();
    const sync = createSync({ transport: net.transport });
    await sync.claim(MATCH);
    server.match.scorerDeviceId = OTHER_PHONE;
    expect(await sync.sync(MATCH)).toEqual({
      kind: 'lockHeld',
      pending: 4,
      lastSeenAt: '2026-12-09T09:55:00Z',
      holder: 'you',
    });
    net.down = true;
    expect(await sync.claim(MATCH)).toEqual({ kind: 'unknown' });
  });

  it('offline: only the phone that was scoring may carry on', async () => {
    const sync = createSync({ transport: net.transport });
    net.down = true;
    expect(await sync.claim(MATCH)).toEqual({ kind: 'unknown' });
    net.down = false;
    await sync.claim(MATCH);
    net.down = true;
    expect(await sync.claim(MATCH)).toEqual({ kind: 'granted', continuing: true });
  });

  it('stops when the match is no longer this account’s to score, instead of trying for ever', async () => {
    await score();
    server.match.scorerDeviceId = OTHER_PHONE;
    const takeLock = () => Promise.reject(new NotAllowedError('not yours'));
    const sync = createSync({ transport: { ...net.transport, takeLock } });
    expect(await sync.sync(MATCH)).toMatchObject({ kind: 'lockHeld', holder: 'scorer' });
  });

  it('picks up what support added, but never over balls still waiting here', async () => {
    const row = (seq: number) => ({
      seq,
      clientId: crypto.randomUUID(),
      event: { type: 'undo' } as const,
    });
    const onServer = [row(0), row(1), row(2)];
    await replaceWithServerEvents(MATCH, onServer.slice(0, 2), 1);
    expect(await adoptNewerEvents(MATCH, onServer.slice(0, 2), 2)).toBe(false);
    expect(await adoptNewerEvents(MATCH, onServer, 2)).toBe(true);
    expect(await loadEvents(MATCH)).toHaveLength(3);
    await appendEvent(MATCH, { type: 'undo' });
    expect(await adoptNewerEvents(MATCH, [...onServer, row(3), row(4)], 3)).toBe(false);
    expect(await unsyncedEvents(MATCH)).toHaveLength(1);
    await forgetMatch(MATCH);
    expect(await loadEvents(MATCH)).toHaveLength(0);
  });

  it('hands over: sends what is waiting, then frees the lock for the other phone', async () => {
    await score();
    const sync = createSync({ transport: net.transport });
    await sync.claim(MATCH);
    await score([{ type: 'undo' }]);
    expect(await sync.handOver(MATCH)).toBeNull();
    expect(server.events).toHaveLength(5);
    expect(server.match.scorerDeviceId).toBeNull();
    expect(sync.state(MATCH)).toEqual({ kind: 'handedOver' });
    expect(server.takeLock(OTHER_PHONE).granted).toBe(true);
  });

  it('does not hand over while balls are still waiting', async () => {
    await score();
    const sync = createSync({ transport: net.transport, schedule: () => () => undefined });
    await sync.claim(MATCH);
    await sync.sync(MATCH);
    await score([{ type: 'undo' }]);
    net.down = true;
    expect(await sync.handOver(MATCH)).toMatch(/haven’t reached the server/);
    expect(server.match.scorerDeviceId).toBe(await deviceId());
  });

  it('tells listeners when the state changes', async () => {
    await score();
    const sync = createSync({ transport: net.transport });
    const seen: string[] = [];
    await sync.claim(MATCH);
    sync.subscribe(() => seen.push(sync.state(MATCH)!.kind));
    await sync.sync(MATCH);
    expect(seen).toEqual(['syncing', 'synced']);
  });
});

describe('outbox', () => {
  it('replaces a match’s events with the server’s, marked synced, and lists matches on the phone', async () => {
    await score();
    await appendEvent('other-match', parseMatchEvent({ type: 'undo' }));
    const server = [{ seq: 0, clientId: crypto.randomUUID(), event: parseMatchEvent(inputs[0]!) }];
    await replaceWithServerEvents(MATCH, server, 5);
    const rows = await db.outbox.where('matchId').equals(MATCH).toArray();
    expect(rows.map((r) => [r.seq, r.syncedAt])).toEqual([[0, 5]]);
    expect((await matchIdsOnPhone()).sort()).toEqual([MATCH, 'other-match'].sort());
  });
});
