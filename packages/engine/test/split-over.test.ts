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
