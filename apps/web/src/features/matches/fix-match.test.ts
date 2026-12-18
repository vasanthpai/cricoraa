import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEvent,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import type { MatchDetails } from './api';
import { matchChangeText, namesUnknownPlayer, tookPart, tossProblem } from './fix-match';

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
  });
});

describe('namesUnknownPlayer', () => {
  it('notices a player swapped in after the viewer opened the page', () => {
    expect(namesUnknownPlayer(log({ ...start, bowlerId: 'a1' }), match)).toBe(false);
    expect(namesUnknownPlayer(log({ type: 'batterIn', playerId: 'h9' }), match)).toBe(true);
    expect(
      namesUnknownPlayer(
        log({ type: 'correction', from: 0, events: [{ ...start, bowlerId: 'a9' }] }),
        match,
      ),
    ).toBe(true);
  });
});
