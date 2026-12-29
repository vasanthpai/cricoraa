import { describe, expect, it } from 'vitest';
import type { MatchEventInput, PlayingConditionsInput } from '@cricoraa/schema';
import { awaitingTieDecision } from '../src';
import { conditions, dot, play, repeat, run, runs, start } from './helpers';

/**
 * The scorer decides a tie (ADR 0030): with `tieDecidedBy: 'scorer'` a level finish waits for
 * the scorer's choice: a super over, a tie, or a coin toss for the winner. Without it the
 * Playing Conditions decide, as before.
 */
const scorerDecides = (more: Partial<PlayingConditionsInput> = {}) =>
  conditions('t5', { oversPerInnings: 1, maxOversPerBowler: 1, tieDecidedBy: 'scorer', ...more });

const over = (...balls: MatchEventInput[]) => [...balls, ...repeat(6 - balls.length, dot)];
const tiedMatch: MatchEventInput[] = [
  start('home'),
  ...over(runs(4, true)),
  start('away'),
  ...over(runs(4, true)),
];
const so = (side: 'home' | 'away', bowlerId: string): MatchEventInput =>
  side === 'home' ? start('home', 'h1', 'h2', bowlerId) : start('away', 'a1', 'a2', bowlerId);
const choose = (
  decision: 'superOver' | 'tie' | 'coinToss',
  winner?: 'home' | 'away',
): MatchEventInput => ({ type: 'tieDecision', decision, ...(winner ? { winner } : {}) });

describe('the scorer decides a tie', () => {
  it('is off by default: the Playing Conditions decide', () => {
    expect(conditions('t5').tieDecidedBy).toBe('rules');
  });

  it('a level finish waits for the scorer', () => {
    const s = play(scorerDecides(), tiedMatch);
    expect(s.result).toBeNull();
    expect(awaitingTieDecision(s)).toBe(true);
  });

  it('even when super overs are on, the scorer is asked first', () => {
    const s = play(scorerDecides({ superOverOnTie: true }), tiedMatch);
    expect(awaitingTieDecision(s)).toBe(true);
    const r = run(scorerDecides({ superOverOnTie: true }), [...tiedMatch, so('away', 'h2')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('tieUndecided');
  });

  it('“leave it a tie” ends the match tied', () => {
    expect(play(scorerDecides(), [...tiedMatch, choose('tie')]).result).toEqual({ kind: 'tie' });
  });

  it('a coin toss names the winner', () => {
    expect(play(scorerDecides(), [...tiedMatch, choose('coinToss', 'away')]).result).toEqual({
      kind: 'win',
      winner: 'away',
      margin: { type: 'coinToss' },
    });
    const r = run(scorerDecides(), [...tiedMatch, choose('coinToss')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('coinTossWinner');
  });

  it('a super over is played under the super-over rules and decides the match', () => {
    const s = play(scorerDecides(), [
      ...tiedMatch,
      choose('superOver'),
      so('away', 'h2'),
      ...over(runs(6, true)),
      so('home', 'a2'),
      runs(6, true),
      runs(1),
    ]);
    expect(s.innings[2]).toMatchObject({ superOver: 1, ballsLimit: 6 });
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'home',
      margin: { type: 'superOver', round: 1 },
    });
  });

  it('a tied super over asks again', () => {
    const tiedSuperOver = [
      ...tiedMatch,
      choose('superOver'),
      so('away', 'h2'),
      ...over(runs(4, true)),
      so('home', 'a2'),
      ...over(runs(4, true)),
    ];
    const s = play(scorerDecides(), tiedSuperOver);
    expect(s.result).toBeNull();
    expect(awaitingTieDecision(s)).toBe(true);
    // The side that batted second in the super over bats first in the next one.
    const again = play(scorerDecides(), [...tiedSuperOver, choose('superOver'), so('home', 'a3')]);
    expect(again.innings[4]).toMatchObject({ superOver: 2, battingSide: 'home' });
    expect(play(scorerDecides(), [...tiedSuperOver, choose('coinToss', 'home')]).result).toEqual({
      kind: 'win',
      winner: 'home',
      margin: { type: 'coinToss' },
    });
  });

  it('is refused when nothing is tied, and once decided', () => {
    const notTied = [start('home'), ...over(runs(4, true)), start('away'), ...over(runs(2))];
    const early = run(scorerDecides(), [start('home'), choose('tie')]);
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.error.code).toBe('notTied');
    const won = run(scorerDecides(), [...notTied, choose('tie')]);
    expect(won.ok).toBe(false);
    const twice = run(scorerDecides(), [...tiedMatch, choose('superOver'), choose('tie')]);
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.error.code).toBe('notTied');
  });

  it('undo takes the choice back', () => {
    const s = play(scorerDecides(), [...tiedMatch, choose('tie'), { type: 'undo' }]);
    expect(s.result).toBeNull();
    expect(awaitingTieDecision(s)).toBe(true);
  });

  it('with the rules deciding, a tie decision is refused', () => {
    const c = conditions('t5', { oversPerInnings: 1, maxOversPerBowler: 1 });
    const r = run(c, [...tiedMatch, choose('tie')]);
    expect(r.ok).toBe(false);
  });
});
