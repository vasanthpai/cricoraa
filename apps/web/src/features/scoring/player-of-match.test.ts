import { describe, expect, it } from 'vitest';
import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
} from '@cricoraa/schema';
import { playerOfMatchChoices, STANDARD_IMPACT } from './player-of-match';
import type { Roster } from './session';

const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  oversPerInnings: 1,
  playersPerSide: 3,
  maxOversPerBowler: null,
});
const roster: Roster = {
  home: {
    name: 'Lions',
    players: [
      { id: 'h1', name: 'Lalit' },
      { id: 'h2', name: 'Lokesh' },
      { id: 'h3', name: 'Lakshman' },
    ],
  },
  away: {
    name: 'Tigers',
    players: [
      { id: 'a1', name: 'Tarun' },
      { id: 'a2', name: 'Tejas' },
      { id: 'a3', name: 'Tilak' },
      // Twelfth man: named in the squad, did nothing to count.
      { id: 'a4', name: 'Tushar' },
    ],
    keeperId: 'a3',
  },
};
const ball = (e: Omit<MatchEventInput & { type: 'ball' }, 'type'> = {}): MatchEventInput => ({
  type: 'ball',
  ...e,
});
const start = (battingSide: 'home' | 'away'): MatchEventInput =>
  battingSide === 'home'
    ? { type: 'inningsStart', battingSide, strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' }
    : { type: 'inningsStart', battingSide, strikerId: 'a1', nonStrikerId: 'a2', bowlerId: 'h1' };

/** Lions 10/1 (h1 6, 4; h2 caught behind by a3), Tigers 11/0 off 2 balls (a1 6, then 5). */
const events = [
  start('home'),
  ball({ batRuns: 6, boundary: true }),
  ball({ batRuns: 4, boundary: true }),
  ball({ wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a3' } }),
  { type: 'batterIn', playerId: 'h3' },
  ball(),
  ball(),
  ball(),
  start('away'),
  ball({ batRuns: 6, boundary: true }),
  ball({ batRuns: 5 }),
].map((e) => parseMatchEvent(e as MatchEventInput));

describe('player of the match choices', () => {
  const state = replay(conditions, events);
  if (!state.ok) throw new Error(state.error.message);
  const choices = playerOfMatchChoices(state.value, events, roster, STANDARD_IMPACT);

  it('puts the suggestion first, from the side that won', () => {
    expect(choices[0]).toMatchObject({ playerId: 'a1', name: 'Tarun', side: 'away' });
    expect(choices[0]!.figures).toBe('11* (2) · 1/10');
  });

  it('shows what each player did', () => {
    expect(choices.find((c) => c.playerId === 'h1')!.figures).toBe('10 (3) · 0/11');
    expect(choices.find((c) => c.playerId === 'a3')!.figures).toBe('1 catch');
  });

  it('lists every player of both XIs once, those who did nothing last', () => {
    expect(choices.map((c) => c.playerId).sort()).toEqual([
      'a1',
      'a2',
      'a3',
      'a4',
      'h1',
      'h2',
      'h3',
    ]);
    expect(choices.at(-1)).toEqual({
      playerId: 'a4',
      name: 'Tushar',
      side: 'away',
      figures: '',
      score: null,
    });
  });
});
