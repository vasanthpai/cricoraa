import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { bowler, conditions, dot, dotOver, play, repeat, run, runs, start } from './helpers';

/**
 * Rain-reduced matches: the umpires announce revised overs and, for the chase, a revised target
 * (worked out by hand or a calculator — the engine applies it, it doesn't compute DLS).
 */
const t20 = conditions('t20');
const noSuperOver = conditions('t20', { superOverOnTie: false });
const revise = (overs: number, target?: number): MatchEventInput => ({
  type: 'reviseInnings',
  overs,
  ...(target === undefined ? {} : { target }),
});

/**
 * Over `o` (0-based) of an innings: five bowlers in rotation, so nobody bowls consecutive overs
 * and each bowls at most 2 of 10 overs. Over 0 is bowled by the opening bowler (no change).
 */
function over(
  o: number,
  side: 'home' | 'away' = 'home',
  balls: () => MatchEventInput[] = () => repeat(6, dot),
): MatchEventInput[] {
  const fielding = side === 'home' ? 'a' : 'h';
  return [...(o === 0 ? [] : [bowler(`${fielding}${(o % 5) + 1}`)]), ...balls()];
}
const overRange = (from: number, to: number, side: 'home' | 'away' = 'home') =>
  Array.from({ length: to - from }, (_, i) => over(from + i, side)).flat();

describe('revised overs', () => {
  it('before the match: both innings get the reduced quota', () => {
    const s = play(t20, [revise(10), start('home'), ...overRange(0, 10), start('away')]);
    expect(s.innings[0]!.closed).toBe('oversComplete');
    expect(s.innings[0]!.legalBalls).toBe(60);
    expect(s.innings[1]!.ballsLimit).toBe(60);
  });

  it('during the first innings: the innings ends at the new quota', () => {
    const s = play(t20, [start('home'), ...overRange(0, 5), revise(8), ...overRange(5, 8)]);
    expect(s.innings[0]!.ballsLimit).toBe(48);
    expect(s.innings[0]!.closed).toBe('oversComplete');
  });

  it('equal to the balls already bowled: the innings ends at once', () => {
    const s = play(t20, [start('home'), ...overRange(0, 6), revise(6)]);
    expect(s.innings[0]!.closed).toBe('oversComplete');
  });

  it('rejects fewer overs than have already been bowled', () => {
    const r = run(t20, [start('home'), ...overRange(0, 6), revise(5)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('revisionTooShort');
  });

  it('rejects more overs than the match allows', () => {
    const r = run(t20, [revise(21)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('revisionTooLong');
  });

  it('scales bowler limits (20 overs, 4 each → 10 overs, 2 each)', () => {
    const base = [
      revise(10),
      start('home'),
      ...repeat(6, dot),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a2'),
    ];
    const r = run(t20, [...base, bowler('a1')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
    expect(play(t20, [...base, bowler('a3')]).innings[0]!.bowlerId).toBe('a3');
  });

  it('rounds the scaled bowler limit up (12 overs → 3 each)', () => {
    const base = [
      revise(12),
      start('home'),
      ...repeat(6, dot),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a2'),
      ...dotOver('a1'),
    ];
    expect(play(t20, base).innings[0]!.bowlers.a1!.legalBalls).toBe(18);
  });
});

describe('revised target', () => {
  // 10-over match; home make 40 (one four per over), then away chase.
  const firstInnings: MatchEventInput[] = [
    revise(10),
    start('home'),
    ...Array.from({ length: 10 }, (_, o) =>
      over(o, 'home', () => [runs(4, true), ...repeat(5, dot)]),
    ).flat(),
  ];

  it('sets the chase target between innings', () => {
    const s = play(t20, [...firstInnings, revise(6, 30), start('away')]);
    expect(s.innings[0]!.runs).toBe(40);
    expect(s.innings[1]!.target).toBe(30);
    expect(s.innings[1]!.ballsLimit).toBe(36);
  });

  it('during the chase: a win when the revised target is reached', () => {
    const s = play(t20, [
      ...firstInnings,
      start('away'),
      runs(4, true),
      revise(5, 8),
      runs(4, true),
    ]);
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'away',
      margin: { type: 'wickets', wickets: 10, ballsRemaining: 28 },
      revisedTarget: true,
    });
  });

  it('a defeat by (target − 1 − runs) when the chase falls short', () => {
    const s = play(t20, [
      ...firstInnings,
      revise(1, 20),
      start('away'),
      runs(4, true),
      ...repeat(5, dot),
    ]);
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'home',
      margin: { type: 'runs', runs: 15 },
      revisedTarget: true,
    });
  });

  it('a tie when the chase ends one short of the revised target (no super over)', () => {
    const s = play(noSuperOver, [
      ...firstInnings,
      revise(1, 5),
      start('away'),
      runs(4, true),
      ...repeat(5, dot),
    ]);
    expect(s.result).toEqual({ kind: 'tie', revisedTarget: true });
  });

  it('…or a super over when the match has them (T20 preset)', () => {
    const s = play(t20, [
      ...firstInnings,
      revise(1, 5),
      start('away'),
      runs(4, true),
      ...repeat(5, dot),
    ]);
    expect(s.result).toBeNull();
    expect(s.innings[1]!.closed).toBe('oversComplete');
  });

  it('a revision that the chase has already passed wins at once', () => {
    const s = play(t20, [
      ...firstInnings,
      start('away'),
      runs(4, true),
      runs(4, true),
      revise(5, 6),
    ]);
    expect(s.result).toMatchObject({ kind: 'win', winner: 'away', revisedTarget: true });
  });

  it('rejects a target in the first innings', () => {
    const r = run(t20, [start('home'), revise(10, 50)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('noChase');
  });

  it('is reversed by undo', () => {
    const s = play(t20, [...firstInnings, start('away'), revise(5, 20), { type: 'undo' }]);
    expect(s.innings[1]!.target).toBe(41);
    expect(s.innings[1]!.ballsLimit).toBe(60);
  });

  it('overs revised without a new target: normal result, no revisedTarget flag', () => {
    const s = play(t20, [
      ...firstInnings,
      start('away'),
      ...over(0, 'away', () => [runs(6, true), ...repeat(5, dot)]),
      ...overRange(1, 10, 'away'),
    ]);
    expect(s.result).toEqual({ kind: 'win', winner: 'home', margin: { type: 'runs', runs: 34 } });
  });
});
