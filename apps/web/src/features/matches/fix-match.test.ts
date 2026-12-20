import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEvent,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import type { MatchDetails } from './api';
import {
  corrections,
  helpOpenUntil,
  matchChangeText,
  namesUnknownPlayer,
  tookPart,
  tossProblem,
} from './fix-match';

const conditions = parsePlayingConditions(getPreset('t5'));
const start = { type: 'inningsStart', battingSide: 'home', strikerId: 'h1', nonStrikerId: 'h2' };
const log = (...events: object[]): MatchEvent[] => events.map((e) => parseMatchEvent(e));
const stateOf = (events: MatchEvent[]): MatchState => {
  const r = replay(conditions, events);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const names = { home: 'Lions', away: 'Tigers' };

describe('tossProblem', () => {
  const played = stateOf(log({ ...start, bowlerId: 'a1' }));

  it('allows any toss before the first innings, or once it is undone', () => {
    expect(tossProblem({ winner: 'away', choice: 'bat' }, null, names)).toBeNull();
    const undone = stateOf(log({ ...start, bowlerId: 'a1' }, { type: 'undo' }));
    expect(tossProblem({ winner: 'away', choice: 'bat' }, undone, names)).toBeNull();
    expect(tossProblem({ winner: 'away' }, null, names)).toBe('Enter the toss.');
  });

  it('afterwards, only a toss where the same team bats first', () => {
    expect(tossProblem({ winner: 'away', choice: 'bowl' }, played, names)).toBeNull();
    expect(tossProblem({ winner: 'away', choice: 'bat' }, played, names)).toMatch(
      /^Lions have already batted first/,
    );
  });
});

describe('tookPart', () => {
  it('counts batters, bowlers and fielders in wickets', () => {
    const events = log(
      { ...start, bowlerId: 'a1' },
      {
        type: 'ball',
        wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' },
      },
    );
    const state = stateOf(events);
    for (const id of ['h1', 'h2', 'a1', 'a2']) expect(tookPart(id, state, events)).toBe(true);
    expect(tookPart('a3', state, events)).toBe(false);
  });

  it('forgets a player picked by mistake and undone, unless a correction could restore them', () => {
    const undone = log(
      { ...start, bowlerId: 'a1' },
      { type: 'undo' },
      { ...start, bowlerId: 'a2' },
    );
    expect(tookPart('a1', stateOf(undone), undone)).toBe(false);
    const corrected = log(
      { ...start, bowlerId: 'a1' },
      { type: 'correction', from: 0, events: [{ ...start, bowlerId: 'a2' }] },
    );
    expect(tookPart('a1', stateOf(corrected), corrected)).toBe(true);
  });
});

const match = {
  home: { id: 'H', name: 'Lions' },
  away: { id: 'A', name: 'Tigers' },
  match_players: ['h1', 'h2', 'a1'].map((id) => ({ players: { id } })),
} as unknown as MatchDetails;

describe('help from support', () => {
  const match = (parts: object) =>
    ({
      home: { id: 't1', name: 'Lions' },
      away: { id: 't2', name: 'Tigers' },
      ...parts,
    }) as MatchDetails;

  it('is open until its time is up, and unknown to older copies', () => {
    const until = '2026-12-19T09:00:00Z';
    const asked = match({ support_requests: { note: 'Help', until } });
    expect(helpOpenUntil(asked, Date.parse('2026-12-19T08:59:00Z'))).toBe(until);
    expect(helpOpenUntil(asked, Date.parse(until))).toBeNull();
    expect(helpOpenUntil(match({ support_requests: null }))).toBeNull();
    expect(helpOpenUntil(match({}))).toBeNull();
  });

  it('is listed with the other corrections, oldest first, with its reason', () => {
    const toss = { kind: 'toss', before: { winner: 'home', choice: 'bat' }, after: {} };
    const list = corrections(
      match({
        match_changes: [
          { ...toss, id: 2, changed_at: '2026-12-18T12:00:00+00:00', by_support: true },
          { ...toss, id: 1, changed_at: '2026-12-18T10:00:00+00:00', by_support: false },
        ],
        support_fixes: [
          { id: 1, reason: 'Over 4 had a six', fixed_at: '2026-12-18T11:00:00+00:00' },
        ],
      }),
    );
    expect(list.map((c) => c.text)).toEqual([
      'Toss corrected: it said Lions won and chose to bat',
      'Corrected by Cricoraa support: Over 4 had a six',
      'Toss corrected: it said Lions won and chose to bat (by Cricoraa support)',
    ]);
    expect(corrections(match({}))).toEqual([]);
  });
});

describe('matchChangeText', () => {
  it('says what was changed', () => {
    const at = { id: 1, changed_at: '2026-12-18T10:00:00Z' };
    expect(
      matchChangeText(
        { ...at, kind: 'toss', before: { winner: 'away', choice: 'bowl' }, after: {} },
        match,
      ),
    ).toBe('Toss corrected: it said Tigers won and chose to bowl');
    expect(
      matchChangeText(
        { ...at, kind: 'player', before: { name: 'Manoj', teamId: 'H' }, after: { name: 'Dev' } },
        match,
      ),
    ).toBe('Dev replaced Manoj in the Lions XI');
    expect(
      matchChangeText(
        {
          ...at,
          kind: 'player',
          before: { name: 'Manoj', teamId: 'H' },
          after: { name: 'Dev', withBalls: true },
        },
        match,
      ),
    ).toBe('Dev replaced Manoj in the Lions XI, with everything scored under that name');
  });
});

describe('namesUnknownPlayer', () => {
  it('notices a player swapped in after the viewer opened the page', () => {
    expect(namesUnknownPlayer(log({ ...start, bowlerId: 'a1' }), match)).toBe(false);
    expect(namesUnknownPlayer(log({ type: 'batterIn', playerId: 'h9' }), match)).toBe(true);
    const moved = log({ type: 'replacePlayer', playerId: 'h1', byId: 'h9' });
    expect(namesUnknownPlayer(moved, match)).toBe(true);
    expect(
      namesUnknownPlayer(
        log({ type: 'correction', from: 0, events: [{ ...start, bowlerId: 'a9' }] }),
        match,
      ),
    ).toBe(true);
  });
});
