import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { batterIn, bowled, conditions, play, run, runs, start } from './helpers';

/**
 * A side can be "all out" with a retired-hurt batter who can't come back. The engine keeps the
 * innings open (the batter may return), so the scorer ends it with `inningsEnd { allOut }`.
 */
const three = conditions('t5', { playersPerSide: 3, oversPerInnings: 1, maxOversPerBowler: 1 });
const allOut: MatchEventInput = { type: 'inningsEnd', reason: 'allOut' };
const retireHurt = (playerId: string): MatchEventInput => ({
  type: 'retire',
  playerId,
  kind: 'hurt',
});

/** h1 retires hurt, h3 comes in and is bowled: only h2 is left, with h1 unable to return. */
const stuck: MatchEventInput[] = [
  start('home'),
  runs(4, true),
  retireHurt('h1'),
  batterIn('h3'),
  bowled('h3'),
];

describe('ending an innings all out with a retired-hurt batter left', () => {
  it('stays open without the event, because the retired batter may return', () => {
    expect(play(three, stuck).innings[0]!.closed).toBeNull();
  });

  it('closes the innings as all out', () => {
    const inn = play(three, [...stuck, allOut]).innings[0]!;
    expect(inn.closed).toBe('allOut');
    expect(inn.runs).toBe(4);
  });

  it('lets the match reach a result', () => {
    const s = play(three, [
      ...stuck,
      allOut,
      start('away'),
      runs(1),
      bowled('a2'),
      batterIn('a3'),
      bowled('a3'),
    ]);
    expect(s.result).toEqual({ kind: 'win', winner: 'home', margin: { type: 'runs', runs: 3 } });
  });

  it('is rejected while a batter who has not batted is still available', () => {
    const r = run(three, [start('home'), bowled('h1'), allOut]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('battersRemaining');
  });

  it('is rejected while both batters are at the crease', () => {
    const r = run(three, [start('home'), retireHurt('h1'), batterIn('h3'), allOut]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('battersRemaining');
  });

  it('is reversed by undo', () => {
    expect(play(three, [...stuck, allOut, { type: 'undo' }]).innings[0]!.closed).toBeNull();
  });
});
