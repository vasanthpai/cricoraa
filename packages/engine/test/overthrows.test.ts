import { describe, expect, it } from 'vitest';
import { conditions, play, start } from './helpers';

/**
 * Law 19.8: an overthrow to the boundary scores the boundary allowance plus the runs completed
 * (and the run in progress if the batters had crossed). Four completed plus four is 8.
 */
const t5 = conditions('t5');

describe('overthrows to the boundary', () => {
  it('4 run plus 4 overthrows: 8 to the batter, not a boundary, no change of strike', () => {
    const inn = play(t5, [start(), { type: 'ball', batRuns: 8 }]).innings[0]!;
    expect(inn.runs).toBe(8);
    expect(inn.batters.h1).toMatchObject({ runs: 8, fours: 0, sixes: 0 });
    expect(inn.strikerId).toBe('h1');
  });

  it('4 leg byes run plus 4 overthrows', () => {
    const inn = play(t5, [start(), { type: 'ball', extra: 'legBye', extraRuns: 8 }]).innings[0]!;
    expect(inn.runs).toBe(8);
    expect(inn.extras.legByes).toBe(8);
  });

  it('a no-ball hit for 4 plus 4 overthrows', () => {
    const inn = play(t5, [start(), { type: 'ball', extra: 'noBall', batRuns: 8 }]).innings[0]!;
    expect(inn.runs).toBe(9);
    expect(inn.batters.h1!.runs).toBe(8);
  });
});
