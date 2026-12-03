import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { bowled, conditions, noBall, play, run, start } from './helpers';

/**
 * Laws 18 and 21: on a no-ball only the penalty is a no-ball extra. Runs taken without the bat
 * touching the ball are byes or leg byes, and are not charged to the bowler.
 */
const t5 = conditions('t5');
type BallInput = Extract<MatchEventInput, { type: 'ball' }>;

const noBallRuns = (
  extraRuns: number,
  noBallRunsKind?: 'bye' | 'legBye',
  boundary = false,
): BallInput => ({
  type: 'ball',
  extra: 'noBall',
  extraRuns,
  boundary,
  ...(noBallRunsKind ? { noBallRunsKind } : {}),
});

describe('byes and leg byes off a no-ball', () => {
  it('records byes as byes and only the penalty as a no-ball', () => {
    const inn = play(t5, [start(), noBallRuns(2, 'bye')]).innings[0]!;
    expect(inn.runs).toBe(3);
    expect(inn.extras).toMatchObject({ noBalls: 1, byes: 2, legByes: 0 });
    expect(inn.bowlers.a1).toMatchObject({ runs: 1, noBalls: 1, legalBalls: 0 });
    expect(inn.batters.h1).toMatchObject({ runs: 0, balls: 1 });
  });

  it('records leg byes as leg byes', () => {
    const inn = play(t5, [start(), noBallRuns(2, 'legBye')]).innings[0]!;
    expect(inn.runs).toBe(3);
    expect(inn.extras).toMatchObject({ noBalls: 1, byes: 0, legByes: 2 });
    expect(inn.bowlers.a1!.runs).toBe(1);
  });

  it('counts runs as byes when the kind is missing (events stored before the field existed)', () => {
    const inn = play(t5, [start(), noBallRuns(2)]).innings[0]!;
    expect(inn.extras).toMatchObject({ noBalls: 1, byes: 2, legByes: 0 });
  });

  it('leaves bat runs off a no-ball unchanged', () => {
    const inn = play(t5, [start(), noBall(4)]).innings[0]!;
    expect(inn.runs).toBe(5);
    expect(inn.extras).toMatchObject({ noBalls: 1, byes: 0, legByes: 0 });
    expect(inn.bowlers.a1!.runs).toBe(5);
    expect(inn.batters.h1).toMatchObject({ runs: 4, balls: 1 });
  });

  it('rotates strike on odd byes run, but not on boundary byes', () => {
    expect(play(t5, [start(), noBallRuns(1, 'bye')]).innings[0]!.strikerId).toBe('h2');
    expect(play(t5, [start(), noBallRuns(2, 'legBye')]).innings[0]!.strikerId).toBe('h1');
    const four = play(t5, [start(), noBallRuns(4, 'bye', true)]).innings[0]!;
    expect(four.strikerId).toBe('h1');
    expect(four.runs).toBe(5);
    expect(four.extras).toMatchObject({ noBalls: 1, byes: 4 });
  });

  it('still gives a free hit after a no-ball with byes', () => {
    const s = play(t5, [start(), noBallRuns(1, 'legBye')]);
    expect(s.innings[0]!.freeHit).toBe(true);
    const r = run(t5, [start(), noBallRuns(1, 'legBye'), bowled('h2')]);
    expect(r.ok).toBe(false);
  });

  it('uses the configured no-ball penalty (tennis-ball box rules: 2)', () => {
    const c = conditions('t8TennisBall', {
      extras: { wideRuns: 1, wideRebowled: true, freeHitOnNoBall: true, noBallRuns: 2 },
    });
    const inn = play(c, [start(), noBallRuns(1, 'legBye')]).innings[0]!;
    expect(inn.runs).toBe(3);
    expect(inn.extras).toMatchObject({ noBalls: 2, legByes: 1 });
    expect(inn.bowlers.a1!.runs).toBe(2);
  });

  it('allows a run out after a bye off a no-ball', () => {
    const inn = play(t5, [
      start(),
      { ...noBallRuns(1, 'bye'), wicket: { kind: 'runOut', playerOutId: 'h1' } },
    ]).innings[0]!;
    expect(inn.runs).toBe(2);
    expect(inn.wickets).toBe(1);
    expect(inn.extras).toMatchObject({ noBalls: 1, byes: 1 });
    expect(inn.batters.h1!.status).toBe('out');
  });

  it('is fully reversed by undo', () => {
    const inn = play(t5, [start(), noBallRuns(3, 'bye'), { type: 'undo' }]).innings[0]!;
    expect(inn.runs).toBe(0);
    expect(inn.extras).toMatchObject({ noBalls: 0, byes: 0 });
    expect(inn.strikerId).toBe('h1');
    expect(inn.freeHit).toBe(false);
  });
});

describe('validation', () => {
  it('rejects a no-ball with both bat runs and byes', () => {
    const r = run(t5, [
      start(),
      { type: 'ball', extra: 'noBall', batRuns: 2, extraRuns: 1, noBallRunsKind: 'bye' },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('invalidBall');
  });

  it.each<MatchEventInput>([
    { type: 'ball', extra: 'bye', extraRuns: 1, noBallRunsKind: 'bye' },
    { type: 'ball', extra: 'wide', extraRuns: 1, noBallRunsKind: 'legBye' },
    { type: 'ball', batRuns: 1, noBallRunsKind: 'bye' },
    { type: 'ball', extra: 'noBall', noBallRunsKind: 'bye' },
  ])('rejects noBallRunsKind where there are no runs off a no-ball: %o', (e) => {
    const r = run(t5, [start(), e]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('invalidBall');
  });
});
