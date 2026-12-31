import { describe, expect, it } from 'vitest';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
} from '@cricoraa/schema';
import { playerBalls } from './balls';

const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  oversPerInnings: 2,
  playersPerSide: 4,
  maxOversPerBowler: null,
});
const ball = (e: Record<string, unknown> = {}): MatchEventInput =>
  ({ type: 'ball', ...e }) as MatchEventInput;

/*
 * Lions: over 1 (a1) h1 4, wide, h1 1, h2 bowled, h3 in, 0, 2, 0.
 *        over 2 (a2) h1 six dots.
 * Tigers chase 9: over 1 (h1) a1 6, 4.
 */
const events = [
  {
    type: 'inningsStart',
    battingSide: 'home',
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
  },
  ball({ batRuns: 4, boundary: true }),
  ball({ extra: 'wide' }),
  ball({ batRuns: 1 }),
  ball({ wicket: { kind: 'bowled', playerOutId: 'h2' } }),
  { type: 'batterIn', playerId: 'h3' },
  ball(),
  ball({ batRuns: 2 }),
  ball(),
  { type: 'bowlerChange', playerId: 'a2' },
  ...Array.from({ length: 6 }, () => ball()),
  {
    type: 'inningsStart',
    battingSide: 'away',
    strikerId: 'a1',
    nonStrikerId: 'a2',
    bowlerId: 'h1',
  },
  ball({ batRuns: 6, boundary: true }),
  ball({ batRuns: 4, boundary: true }),
].map((e) => parseMatchEvent(e as MatchEventInput));

const labels = (marks: { label: string }[]) => marks.map((m) => m.label || '·').join(' ');

describe('playerBalls', () => {
  it('lists every ball a batter faced, not the wides', () => {
    const { batting } = playerBalls(conditions, events, ['h1']);
    expect(labels(batting)).toBe('4 1 · · · · · ·');
    expect(batting[0]).toEqual({ kind: 'four', label: '4' });
    expect(labels(playerBalls(conditions, events, ['h2']).batting)).toBe('W');
  });

  it('lists every ball a bowler bowled, wides and wickets included', () => {
    const { bowling } = playerBalls(conditions, events, ['a1']);
    expect(labels(bowling)).toBe('4 wd 1 W · 2 ·');
    expect(bowling.map((m) => m.kind)).toEqual([
      'four',
      'extra',
      'run',
      'wicket',
      'dot',
      'run',
      'dot',
    ]);
    expect(playerBalls(conditions, events, ['h1']).bowling.map((m) => m.kind)).toEqual([
      'six',
      'four',
    ]);
  });

  it('counts one person’s records together, and is empty for a player who did nothing', () => {
    expect(labels(playerBalls(conditions, events, ['zz', 'h2']).batting)).toBe('W');
    expect(playerBalls(conditions, events, ['zz'])).toEqual({ batting: [], bowling: [] });
  });
});
