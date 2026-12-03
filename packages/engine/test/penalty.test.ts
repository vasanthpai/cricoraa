import { describe, expect, it } from 'vitest';
import type { MatchEventInput, TeamSide } from '@cricoraa/schema';
import { conditions, dotOver, play, run, runs, start } from './helpers';

/**
 * Law 41.17: penalty runs to the fielding side go to its most recent completed innings, or to
 * its next innings if it hasn't batted yet. Never credited to a batter or charged to a bowler.
 */
const t1 = conditions('t5', { oversPerInnings: 1 });
const penalty = (side: TeamSide, n = 5): MatchEventInput => ({ type: 'penalty', side, runs: n });

/** Home bats one over: 4, 4, then four dots = 8 all out of overs. */
const firstInnings: MatchEventInput[] = [
  start('home'),
  runs(4, true),
  runs(4, true),
  ...Array.from({ length: 4 }, () => ({ type: 'ball' }) as MatchEventInput),
];

describe('penalty runs to the batting side', () => {
  it('adds them to the current innings as penalty extras', () => {
    const inn = play(t1, [start('home'), penalty('home')]).innings[0]!;
    expect(inn.runs).toBe(5);
    expect(inn.extras.penalties).toBe(5);
  });
});

describe('penalty runs to the fielding side', () => {
  it('in the first innings, are held and added when that side bats', () => {
    const s = play(t1, [start('home'), penalty('away'), ...firstInnings.slice(1)]);
    expect(s.innings[0]!.runs).toBe(8);
    expect(s.innings[0]!.extras.penalties).toBe(0);
    const chase = play(t1, [
      start('home'),
      penalty('away'),
      ...firstInnings.slice(1),
      start('away'),
    ]).innings[1]!;
    expect(chase.runs).toBe(5);
    expect(chase.extras.penalties).toBe(5);
    expect(chase.target).toBe(9);
  });

  it('before any ball of the first innings, are still held for that side', () => {
    const s = play(t1, [start('home'), penalty('away', 3)]);
    expect(s.innings[0]!.runs).toBe(0);
    expect(s.pendingPenalties).toEqual({ home: 0, away: 3 });
  });

  it('in the second innings, are added to the first-innings total and raise the target', () => {
    const s = play(t1, [...firstInnings, start('away'), runs(4, true), penalty('home')]);
    const [first, chase] = s.innings;
    expect(first!.runs).toBe(13);
    expect(first!.extras.penalties).toBe(5);
    expect(chase!.target).toBe(14);
    expect(chase!.runs).toBe(4);
    expect(chase!.closed).toBeNull();
    expect(s.result).toBeNull();
  });

  it('can stop a chase that had nearly reached the target from finishing', () => {
    // Away needs 9; on 8 a penalty to home raises it to 14, then a 4 is not enough.
    const s = play(t1, [
      ...firstInnings,
      start('away'),
      runs(4, true),
      runs(4, true),
      penalty('home'),
      runs(4, true),
    ]);
    expect(s.innings[1]!.runs).toBe(12);
    expect(s.result).toBeNull();
  });

  it('decide the result when the chase ends short of the raised target', () => {
    const s = play(t1, [
      ...firstInnings,
      start('away'),
      penalty('home'),
      runs(4, true),
      runs(4, true),
      runs(4, true),
      runs(0),
      runs(0),
      runs(0),
    ]);
    expect(s.result).toEqual({ kind: 'win', winner: 'home', margin: { type: 'runs', runs: 1 } });
  });

  it('let the chasing side win at once if held penalties already pass the target', () => {
    const tiny: MatchEventInput[] = [start('home'), penalty('away', 10), ...dotOver('a1').slice(1)];
    const s = play(t1, [...tiny, start('away')]);
    expect(s.innings[1]!.runs).toBe(10);
    expect(s.result).toMatchObject({ kind: 'win', winner: 'away' });
  });

  it('are never credited to a batter or charged to a bowler', () => {
    const s = play(t1, [...firstInnings, start('away'), penalty('home'), penalty('away', 2)]);
    for (const inn of s.innings) {
      const batterRuns = Object.values(inn.batters).reduce((n, b) => n + b.runs, 0);
      const extras = Object.values(inn.extras).reduce((n, x) => n + x, 0);
      expect(inn.runs).toBe(batterRuns + extras);
    }
    expect(s.innings[1]!.bowlers.h1!.runs).toBe(0);
  });

  it('are reversed by undo, restoring totals and target', () => {
    const s = play(t1, [...firstInnings, start('away'), penalty('home'), { type: 'undo' }]);
    expect(s.innings[0]!.runs).toBe(8);
    expect(s.innings[1]!.target).toBe(9);
  });

  it('are rejected once the match has a result', () => {
    const done = [...firstInnings, start('away'), ...Array.from({ length: 6 }, () => runs(0))];
    expect(play(t1, done).result).not.toBeNull();
    const r = run(t1, [...done, penalty('home')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('matchComplete');
  });
});
