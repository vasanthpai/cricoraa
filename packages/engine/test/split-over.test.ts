import { describe, expect, it } from 'vitest';
import { bowler, conditions, dot, play, repeat, run, start } from './helpers';

// Law 17.6: no bowler may bowl two overs in a row, nor parts of them. Law 17.8: a bowler
// unable to finish an over is replaced, and the over is finished by someone else (#87).
const t20 = conditions('t20');

describe('a bowler replaced during an over', () => {
  it('the replacement finishes the over and is credited with their balls', () => {
    const s = play(t20, [start(), dot(), dot(), bowler('a2'), ...repeat(4, dot)]);
    const inn = s.innings[0]!;
    expect(inn.bowlers.a1!.legalBalls).toBe(2);
    expect(inn.bowlers.a2!.legalBalls).toBe(4);
    expect(inn.legalBalls).toBe(6);
    expect(inn.bowlerId).toBeNull();
  });

  it('neither of them may bowl the next over', () => {
    const split = [start(), dot(), dot(), bowler('a2'), ...repeat(4, dot)];
    for (const next of ['a1', 'a2']) {
      const r = run(t20, [...split, bowler(next)]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('consecutiveOvers');
    }
    expect(run(t20, [...split, bowler('a3')]).ok).toBe(true);
  });

  it('the bowler of the previous over may not finish this one', () => {
    const r = run(t20, [start(), ...repeat(6, dot), bowler('a2'), dot(), bowler('a1')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('consecutiveOvers');
  });

  it('both may bowl again after an over in between', () => {
    const s = play(t20, [
      start(),
      dot(),
      dot(),
      bowler('a2'),
      ...repeat(4, dot),
      bowler('a3'),
      ...repeat(6, dot),
      bowler('a1'),
      dot(),
    ]);
    expect(s.innings[0]!.bowlers.a1!.legalBalls).toBe(3);
  });

  it('a bowler picked for an over and changed before bowling a ball is not barred', () => {
    // The scorer picked the wrong name and changed it before the first ball.
    const s = play(t20, [
      start(),
      ...repeat(6, dot),
      bowler('a2'),
      bowler('a3'),
      ...repeat(6, dot),
      bowler('a2'),
      dot(),
    ]);
    expect(s.innings[0]!.bowlers.a2!.legalBalls).toBe(1);
  });
});

describe('bowler limits when a bowler is replaced during an over', () => {
  const oneEach = conditions('t5', { maxOversPerBowler: 1 });

  it('a bowler who has bowled their overs may not finish someone else’s over', () => {
    // a1 bowls over 1 (their only over), a2 over 2, a3 starts over 3 and is hurt.
    const r = run(oneEach, [
      start(),
      ...repeat(6, dot),
      bowler('a2'),
      ...repeat(6, dot),
      bowler('a3'),
      dot(),
      bowler('a1'),
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
  });

  it('a bowler with overs left may finish it', () => {
    const s = play(oneEach, [
      start(),
      ...repeat(6, dot),
      bowler('a2'),
      ...repeat(6, dot),
      bowler('a3'),
      dot(),
      bowler('a4'),
      ...repeat(5, dot),
    ]);
    expect(s.innings[0]!.bowlers.a4!.legalBalls).toBe(5);
  });
});

describe('part overs and the over limit', () => {
  // a1 bowls 2 balls of over 1 and is hurt; a2 finishes it; a3 bowls over 2.
  const partOver = [start(), dot(), dot(), bowler('a2'), ...repeat(4, dot), bowler('a3')];
  const overTwo = repeat(6, dot);

  describe('a part over counts as a full over (the default)', () => {
    const oneEach = conditions('t5', { maxOversPerBowler: 1 });
    const twoEach = conditions('t5', { maxOversPerBowler: 2 });

    it('a bowler who bowled part of an over has used their only over', () => {
      for (const who of ['a1', 'a2']) {
        const r = run(oneEach, [...partOver, ...overTwo, bowler(who)]);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
      }
    });

    it('with 2 each, two part overs use up both', () => {
      // Over 3: a1 bowls 3 balls and is hurt again, a4 finishes it. Over 4: a3. Over 5: a1?
      const r = run(twoEach, [
        ...partOver,
        ...overTwo,
        bowler('a1'),
        ...repeat(3, dot),
        bowler('a4'),
        ...repeat(3, dot),
        bowler('a3'),
        ...repeat(6, dot),
        bowler('a1'),
      ]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
    });

    it('a bowler who has bowled in their overs may not finish another', () => {
      // Over 3: a4 bowls a ball and is hurt; a1 bowled in over 1 and may not finish over 3.
      const r = run(oneEach, [...partOver, ...overTwo, bowler('a4'), dot(), bowler('a1')]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
    });

    it('the default is on', () => {
      expect(oneEach.partOverCountsAsOver).toBe(true);
    });
  });

  describe('counting balls instead', () => {
    const oneEach = conditions('t5', { maxOversPerBowler: 1, partOverCountsAsOver: false });
    const twoEach = conditions('t5', { maxOversPerBowler: 2, partOverCountsAsOver: false });

    it('a bowler with 2 balls bowled cannot start a whole over with 1 over each', () => {
      const r = run(oneEach, [...partOver, ...overTwo, bowler('a1')]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
    });

    it('two part overs that add up to 1 over leave room for 1 more with 2 each', () => {
      // a1: 2 balls in over 1, 4 balls in over 3, so 1 over in all; over 5 brings it to 2.
      const s = play(twoEach, [
        ...partOver,
        ...overTwo,
        bowler('a4'),
        dot(),
        dot(),
        bowler('a1'),
        ...repeat(4, dot),
        bowler('a3'),
        ...repeat(6, dot),
        bowler('a1'),
        ...repeat(6, dot),
      ]);
      expect(s.innings[0]!.bowlers.a1!.legalBalls).toBe(12);
    });

    it('a replacement may finish an over only if its balls fit the limit', () => {
      // a3 has bowled over 2; over 4 has 5 balls left, which would take a3 past 1 over.
      const r = run(oneEach, [
        ...partOver,
        ...overTwo,
        bowler('a4'),
        ...repeat(6, dot),
        bowler('a5'),
        dot(),
        bowler('a3'),
      ]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
    });
  });
});
