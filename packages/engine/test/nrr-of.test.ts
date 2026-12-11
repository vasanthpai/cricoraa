import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { nrrOf } from '../src/nrr';
import { batterIn, bowled, conditions, dot, play, repeat, runs, start } from './helpers';

/** 2 overs a side, 3 a side: 12 balls an innings. */
const c = conditions('t5', { oversPerInnings: 2, playersPerSide: 3, maxOversPerBowler: 1 });
const over2 = (bowlerId: string): MatchEventInput => ({
  type: 'bowlerChange',
  playerId: bowlerId,
});

/** Home bat 12 balls for 10 (a four, a six, dots). */
const homeInnings: MatchEventInput[] = [
  start('home'),
  runs(4, true),
  ...repeat(5, dot),
  over2('a2'),
  runs(6, true),
  ...repeat(5, dot),
];

describe('nrrOf: one match, from one side', () => {
  it('a normal match: both innings as played', () => {
    const s = play(c, [
      ...homeInnings,
      start('away'),
      runs(1),
      ...repeat(5, dot),
      over2('h2'),
      ...repeat(6, dot),
    ]);
    expect(s.result?.kind).toBe('win');
    expect(nrrOf(s, 'home')).toEqual({
      ballsPerOver: 6,
      batting: { runs: 10, legalBalls: 12, allOut: false, quotaBalls: 12 },
      bowling: { runs: 1, legalBalls: 12, allOut: false, quotaBalls: 12 },
    });
    expect(nrrOf(s, 'away')).toEqual({
      ballsPerOver: 6,
      batting: { runs: 1, legalBalls: 12, allOut: false, quotaBalls: 12 },
      bowling: { runs: 10, legalBalls: 12, allOut: false, quotaBalls: 12 },
    });
  });

  it('a chase that ends early uses the balls actually faced', () => {
    const s = play(c, [...homeInnings, start('away'), runs(6, true), runs(6, true)]);
    expect(nrrOf(s, 'away')!.batting).toEqual({
      runs: 12,
      legalBalls: 2,
      allOut: false,
      quotaBalls: 12,
    });
  });

  it('an all-out side is marked so NRR counts its full quota', () => {
    const s = play(c, [...homeInnings, start('away'), bowled('a1'), batterIn('a3'), bowled('a3')]);
    expect(nrrOf(s, 'away')!.batting).toEqual({
      runs: 0,
      legalBalls: 2,
      allOut: true,
      quotaBalls: 12,
    });
  });

  it('rain: the revised overs are the quota', () => {
    const s = play(c, [
      { type: 'reviseInnings', overs: 1 },
      start('home'),
      runs(4, true),
      ...repeat(5, dot),
      start('away'),
      ...repeat(6, dot),
    ]);
    expect(nrrOf(s, 'home')!.batting.quotaBalls).toBe(6);
    expect(nrrOf(s, 'home')!.bowling.quotaBalls).toBe(6);
  });

  it('rain with a revised target: the side batting first is counted as target − 1 off the revised overs', () => {
    const s = play(c, [
      ...homeInnings,
      { type: 'reviseInnings', overs: 1, target: 8 },
      start('away'),
      runs(4, true),
      ...repeat(5, dot),
    ]);
    expect(s.result).toMatchObject({ kind: 'win', winner: 'home', revisedTarget: true });
    expect(nrrOf(s, 'home')).toEqual({
      ballsPerOver: 6,
      batting: { runs: 7, legalBalls: 6, allOut: false, quotaBalls: 6 },
      bowling: { runs: 4, legalBalls: 6, allOut: false, quotaBalls: 6 },
    });
  });

  it('a side that concedes is counted as facing its full quota', () => {
    const s = play(c, [
      ...homeInnings,
      start('away'),
      runs(1),
      { type: 'inningsEnd', reason: 'conceded' },
    ]);
    expect(nrrOf(s, 'away')!.batting).toEqual({
      runs: 1,
      legalBalls: 1,
      allOut: true,
      quotaBalls: 12,
    });
  });

  it('super overs are left out', () => {
    const tie = conditions('t5', {
      oversPerInnings: 1,
      playersPerSide: 3,
      maxOversPerBowler: 1,
      superOverOnTie: true,
    });
    const s = play(tie, [
      start('home'),
      runs(4, true),
      ...repeat(5, dot),
      start('away'),
      runs(4, true),
      ...repeat(5, dot),
      start('away', 'a1', 'a2', 'h2'),
      runs(6, true),
      ...repeat(5, dot),
      start('home', 'h1', 'h2', 'a2'),
      ...repeat(6, dot),
    ]);
    expect(s.result).toMatchObject({ kind: 'win', winner: 'away', margin: { type: 'superOver' } });
    expect(nrrOf(s, 'away')).toEqual({
      ballsPerOver: 6,
      batting: { runs: 4, legalBalls: 6, allOut: false, quotaBalls: 6 },
      bowling: { runs: 4, legalBalls: 6, allOut: false, quotaBalls: 6 },
    });
  });

  it('no result, awarded matches and unfinished matches do not count', () => {
    expect(nrrOf(play(c, [{ type: 'inningsEnd', reason: 'abandoned' }]), 'home')).toBeNull();
    expect(
      nrrOf(
        play(c, [...homeInnings, start('away'), { type: 'inningsEnd', reason: 'abandoned' }]),
        'home',
      ),
    ).toBeNull();
    expect(
      nrrOf(
        play(c, [...homeInnings, { type: 'matchAwarded', winner: 'home', reason: 'forfeit' }]),
        'home',
      ),
    ).toBeNull();
    expect(nrrOf(play(c, homeInnings), 'home')).toBeNull();
  });
});
