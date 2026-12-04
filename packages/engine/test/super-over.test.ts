import { describe, expect, it } from 'vitest';
import type { MatchEventInput, PlayingConditionsInput } from '@cricoraa/schema';
import { batterIn, bowled, conditions, dot, play, repeat, run, runs, start } from './helpers';

/**
 * Super overs (issue #10). The organizer chooses what happens if a super over is tied again and
 * whether a bowler may bowl consecutive super overs; 2 wickets and 1 over are the defaults.
 */
const withSuperOver = (superOver: PlayingConditionsInput['superOver'] = {}) =>
  conditions('t5', { oversPerInnings: 1, maxOversPerBowler: 1, superOverOnTie: true, superOver });

const over = (...balls: MatchEventInput[]) => [...balls, ...repeat(6 - balls.length, dot)];

/** 1-over match tied on 4: home hit a four, away hit a four. */
const tiedMatch: MatchEventInput[] = [
  start('home'),
  ...over(runs(4, true)),
  start('away'),
  ...over(runs(4, true)),
];

/** Super-over innings: side, two openers and the bowler. */
const so = (side: 'home' | 'away', bowlerId: string): MatchEventInput =>
  side === 'home' ? start('home', 'h1', 'h2', bowlerId) : start('away', 'a1', 'a2', bowlerId);

describe('super over', () => {
  it('without super overs a tie stays a tie', () => {
    const c = conditions('t5', { oversPerInnings: 1, maxOversPerBowler: 1 });
    expect(play(c, tiedMatch).result).toEqual({ kind: 'tie' });
  });

  it('defaults: 2 wickets, 1 over, repeat if tied again, no cap, no repeat bowler', () => {
    expect(withSuperOver().superOver).toEqual({
      wickets: 2,
      overs: 1,
      ifTiedAgain: 'repeat',
      maxSuperOvers: null,
      sameBowlerAgain: false,
    });
  });

  it('a tie with super overs on waits for the super over', () => {
    const s = play(withSuperOver(), tiedMatch);
    expect(s.innings[1]!.closed).toBe('oversComplete');
    expect(s.result).toBeNull();
  });

  it('the side that batted second bats first in the super over', () => {
    const r = run(withSuperOver(), [...tiedMatch, so('home', 'a2')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('superOverBattingOrder');
    const s = play(withSuperOver(), [...tiedMatch, so('away', 'h2')]);
    expect(s.innings[2]).toMatchObject({ superOver: 1, battingSide: 'away', ballsLimit: 6 });
  });

  it('decides the match: the higher super-over score wins', () => {
    const s = play(withSuperOver(), [
      ...tiedMatch,
      so('away', 'h2'),
      ...over(runs(6, true)),
      so('home', 'a2'),
      runs(6, true),
      runs(1),
    ]);
    expect(s.innings[3]!.target).toBe(7);
    expect(s.innings[3]!.closed).toBe('targetReached');
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'home',
      margin: { type: 'superOver', round: 1 },
    });
  });

  it('a super-over innings ends after 2 wickets', () => {
    const s = play(withSuperOver(), [
      ...tiedMatch,
      so('away', 'h2'),
      bowled('a1'),
      batterIn('a3'),
      bowled('a3'),
    ]);
    expect(s.innings[2]).toMatchObject({ wickets: 2, legalBalls: 2, closed: 'allOut' });
  });

  describe('tied again', () => {
    const tiedSuperOver: MatchEventInput[] = [
      ...tiedMatch,
      so('away', 'h2'),
      ...over(runs(6, true)),
      so('home', 'a2'),
      ...over(runs(6, true)),
    ];

    it('repeat: another super over, the other side batting first', () => {
      const s = play(withSuperOver(), tiedSuperOver);
      expect(s.result).toBeNull();
      const next = play(withSuperOver(), [...tiedSuperOver, so('home', 'a3')]);
      expect(next.innings[4]).toMatchObject({ superOver: 2, battingSide: 'home' });
    });

    it('repeat with a cap: a tie once the cap is reached', () => {
      const s = play(withSuperOver({ maxSuperOvers: 1 }), tiedSuperOver);
      expect(s.result).toEqual({ kind: 'tie' });
    });

    it('tie: the match is a tie after one tied super over', () => {
      const s = play(withSuperOver({ ifTiedAgain: 'tie' }), tiedSuperOver);
      expect(s.result).toEqual({ kind: 'tie' });
    });

    it('boundary count: the side with more boundaries in the match wins', () => {
      const c = withSuperOver({ ifTiedAgain: 'boundaryCount' });
      // Main match: home a four (1 boundary), away four singles (0). Super over: away a six (1),
      // home a four and a single and a single... = 6 with 1 boundary. Home 2, away 1.
      const s = play(c, [
        start('home'),
        ...over(runs(4, true)),
        start('away'),
        ...over(runs(1), runs(1), runs(1), runs(1)),
        so('away', 'h2'),
        ...over(runs(6, true)),
        so('home', 'a2'),
        ...over(runs(4, true), runs(1), runs(1)),
      ]);
      expect(s.result).toEqual({ kind: 'win', winner: 'home', margin: { type: 'boundaryCount' } });
    });

    it('boundary count level too: a tie', () => {
      const s = play(withSuperOver({ ifTiedAgain: 'boundaryCount' }), tiedSuperOver);
      expect(s.result).toEqual({ kind: 'tie' });
    });

    it('the bowler of the previous super over cannot bowl the next one by default', () => {
      const r = run(withSuperOver(), [...tiedSuperOver, so('home', 'a2')]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('superOverBowler');
    });

    it('…unless the organizer allows it', () => {
      const s = play(withSuperOver({ sameBowlerAgain: true }), [
        ...tiedSuperOver,
        so('home', 'a2'),
      ]);
      expect(s.innings[4]!.bowlerId).toBe('a2');
    });
  });

  it('rejects a rain revision during a super over', () => {
    const r = run(withSuperOver(), [
      ...tiedMatch,
      so('away', 'h2'),
      { type: 'reviseInnings', overs: 1 },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('superOverInProgress');
  });

  it('rejects a third innings when the match was not tied', () => {
    const r = run(withSuperOver(), [
      start('home'),
      ...over(runs(6, true)),
      start('away'),
      ...over(runs(4, true)),
      so('away', 'h2'),
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('matchComplete');
  });

  it('undo steps back from the super over to the tied match', () => {
    const s = play(withSuperOver(), [...tiedMatch, so('away', 'h2'), { type: 'undo' }]);
    expect(s.innings).toHaveLength(2);
    expect(s.result).toBeNull();
  });
});
