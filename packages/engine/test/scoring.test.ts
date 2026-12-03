import { describe, expect, it } from 'vitest';
import {
  batterIn,
  bowled,
  bowler,
  bye,
  conditions,
  dot,
  noBall,
  play,
  repeat,
  run,
  runs,
  start,
  wide,
} from './helpers';

const t5 = conditions('t5');

describe('legal deliveries and strike rotation', () => {
  it('counts runs and balls and rotates strike on odd runs', () => {
    const s = play(t5, [start(), runs(1), runs(2), runs(4, true)]);
    const inn = s.innings[0]!;
    expect(inn.runs).toBe(7);
    expect(inn.legalBalls).toBe(3);
    expect(inn.strikerId).toBe('h2'); // h1 took a single, h2 then scored 2 and 4
    expect(inn.batters.h2).toMatchObject({ runs: 6, balls: 2, fours: 1 });
    expect(inn.batters.h1).toMatchObject({ runs: 1, balls: 1 });
  });

  it('swaps ends and clears the bowler at the end of the over', () => {
    const s = play(t5, [start(), ...repeat(6, dot)]);
    const inn = s.innings[0]!;
    expect(inn.strikerId).toBe('h2');
    expect(inn.bowlerId).toBeNull();
    expect(inn.previousOverBowlerId).toBe('a1');
  });

  it('requires a bowler before the first ball of a new over', () => {
    const r = run(t5, [start(), ...repeat(6, dot), dot()]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('invalidBall');
  });
});

describe('extras', () => {
  it('a wide adds the penalty, is re-bowled and is charged to the bowler', () => {
    const s = play(t5, [start(), wide(), wide(2)]);
    const inn = s.innings[0]!;
    expect(inn.runs).toBe(4); // 1 + (1 + 2 run)
    expect(inn.legalBalls).toBe(0);
    expect(inn.extras.wides).toBe(4);
    expect(inn.bowlers.a1).toMatchObject({ runs: 4, wides: 2, legalBalls: 0 });
    expect(inn.batters.h1!.balls).toBe(0);
    expect(inn.strikerId).toBe('h1'); // 2 runs run → no change
  });

  it('a wide that is not re-bowled counts as a ball (tennis-ball rule)', () => {
    const c = conditions('t5', { extras: { wideRebowled: false } });
    const s = play(c, [start(), wide()]);
    expect(s.innings[0]!.legalBalls).toBe(1);
  });

  it('configurable wide value (2 runs)', () => {
    const c = conditions('t5', { extras: { wideRuns: 2 } });
    expect(play(c, [start(), wide()]).innings[0]!.runs).toBe(2);
  });

  it('a no-ball gives a free hit that survives a wide and ends after a legal ball', () => {
    const afterNoBall = play(t5, [start(), noBall(4)]);
    expect(afterNoBall.innings[0]!.freeHit).toBe(true);
    expect(afterNoBall.innings[0]!.batters.h1).toMatchObject({ runs: 4, balls: 1 });
    expect(afterNoBall.innings[0]!.runs).toBe(5);

    expect(play(t5, [start(), noBall(), wide()]).innings[0]!.freeHit).toBe(true);
    expect(play(t5, [start(), noBall(), dot()]).innings[0]!.freeHit).toBe(false);
  });

  it('cannot be bowled off a free hit, but can be run out', () => {
    const bowledOnFreeHit = run(t5, [start(), noBall(), bowled('h1')]);
    expect(bowledOnFreeHit.ok).toBe(false);

    const runOut = play(t5, [
      start(),
      noBall(),
      { type: 'ball', batRuns: 1, wicket: { kind: 'runOut', playerOutId: 'h1' } },
    ]);
    expect(runOut.innings[0]!.wickets).toBe(1);
  });

  it('byes go to extras, not to the batter or the bowler', () => {
    const s = play(t5, [start(), bye(1)]);
    const inn = s.innings[0]!;
    expect(inn.extras.byes).toBe(1);
    expect(inn.batters.h1).toMatchObject({ runs: 0, balls: 1 });
    expect(inn.bowlers.a1!.runs).toBe(0);
    expect(inn.strikerId).toBe('h2');
  });

  it('rejects batter runs on a wide', () => {
    expect(run(t5, [start(), { type: 'ball', extra: 'wide', batRuns: 1 }]).ok).toBe(false);
  });
});

describe('wickets', () => {
  it('credits the bowler, leaves a vacancy and needs a new batter', () => {
    const s = play(t5, [start(), bowled('h1')]);
    const inn = s.innings[0]!;
    expect(inn.wickets).toBe(1);
    expect(inn.strikerId).toBeNull();
    expect(inn.bowlers.a1!.wickets).toBe(1);
    expect(inn.batters.h1!.dismissal).toMatchObject({ kind: 'bowled', bowlerId: 'a1' });
    expect(run(t5, [start(), bowled('h1'), dot()]).ok).toBe(false);
    expect(play(t5, [start(), bowled('h1'), batterIn('h3')]).innings[0]!.strikerId).toBe('h3');
  });

  it('run out of the non-striker after a completed run does not credit the bowler', () => {
    const s = play(t5, [
      start(),
      { type: 'ball', batRuns: 1, wicket: { kind: 'runOut', playerOutId: 'h2' } },
    ]);
    const inn = s.innings[0]!;
    expect(inn.runs).toBe(1);
    expect(inn.strikerId).toBeNull(); // h2 had crossed to the striker's end and was run out
    expect(inn.nonStrikerId).toBe('h1');
    expect(inn.bowlers.a1!.wickets).toBe(0);
  });

  it('only the striker can be caught', () => {
    const r = run(t5, [start(), { type: 'ball', wicket: { kind: 'caught', playerOutId: 'h2' } }]);
    expect(r.ok).toBe(false);
  });
});

describe('bowling restrictions', () => {
  it('a bowler cannot bowl consecutive overs', () => {
    const r = run(t5, [start(), ...repeat(6, dot), bowler('a1')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('consecutiveOvers');
  });

  it('enforces the max overs per bowler', () => {
    // T5: max 1 over each
    const r = run(t5, [start(), ...repeat(6, dot), bowler('a2'), ...repeat(6, dot), bowler('a1')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
  });
});

describe('retirement', () => {
  it('retires a batter automatically at the configured score (not out, not a wicket)', () => {
    const c = conditions('t8TennisBall'); // retire at 30
    const s = play(c, [start(), ...repeat(5, () => runs(6, true))]);
    const inn = s.innings[0]!;
    expect(inn.batters.h1!.status).toBe('retiredNotOut');
    expect(inn.wickets).toBe(0);
  });

  it('retired hurt can return', () => {
    const s = play(t5, [
      start(),
      { type: 'retire', playerId: 'h1', kind: 'hurt' },
      batterIn('h3'),
      bowled('h3'),
      batterIn('h1'),
    ]);
    expect(s.innings[0]!.batters.h1!.status).toBe('notOut');
  });
});
