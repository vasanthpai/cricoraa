import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { conditions, dot, play, run, runs, start } from './helpers';

const tiny = conditions('t5', { oversPerInnings: 1, playersPerSide: 3, maxOversPerBowler: 1 });

const awarded = (
  winner: 'home' | 'away',
  reason: 'walkover' | 'forfeit' | 'awarded' = 'walkover',
): MatchEventInput => ({ type: 'matchAwarded', winner, reason });

const abandon = (): MatchEventInput => ({ type: 'inningsEnd', reason: 'abandoned' });

describe('awarded matches (walkover, forfeit, awarded)', () => {
  it('a walkover before the first ball is a win for the side that turned up', () => {
    const s = play(tiny, [awarded('away')]);
    expect(s.innings).toEqual([]);
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'away',
      margin: { type: 'awarded', reason: 'walkover' },
    });
  });

  it('a match can be awarded during play (a side refuses to continue)', () => {
    const s = play(tiny, [start('home'), runs(4, true), dot(), awarded('home', 'awarded')]);
    expect(s.innings[0]!.runs).toBe(4);
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'home',
      margin: { type: 'awarded', reason: 'awarded' },
    });
  });

  it('nothing can follow an awarded match', () => {
    const r = run(tiny, [awarded('home', 'forfeit'), start('home')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('matchComplete');
  });

  it('undo takes the award back', () => {
    const s = play(tiny, [awarded('home'), { type: 'undo' }]);
    expect(s.result).toBeNull();
  });
});

describe('abandoned without play', () => {
  it('before the first ball: no result', () => {
    const s = play(tiny, [abandon()]);
    expect(s.innings).toEqual([]);
    expect(s.result).toEqual({ kind: 'noResult' });
  });

  it('between innings: no result', () => {
    const s = play(tiny, [
      start('home'),
      runs(4, true),
      ...Array.from({ length: 5 }, dot),
      abandon(),
    ]);
    expect(s.innings[0]!.closed).toBe('oversComplete');
    expect(s.result).toEqual({ kind: 'noResult' });
  });

  it('other ways to end an innings still need an innings', () => {
    const r = run(tiny, [{ type: 'inningsEnd', reason: 'conceded' }]);
    expect(r.ok).toBe(false);
  });
});
