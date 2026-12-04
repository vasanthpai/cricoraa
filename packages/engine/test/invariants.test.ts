import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { MatchEventInput } from '@cricoraa/schema';
import { applyEvent, createMatch } from '../src/apply-event';
import { parseScoringEvent } from '@cricoraa/schema';
import { conditions } from './helpers';
import type { MatchState } from '../src/types';

/**
 * Property test: feed thousands of random deliveries through the engine (skipping anything it
 * rejects, choosing new bowlers and batters as needed) and check invariants after every event.
 */
const ballArb: fc.Arbitrary<MatchEventInput> = fc.oneof(
  fc.record({ type: fc.constant('ball' as const), batRuns: fc.integer({ min: 0, max: 6 }) }),
  fc.record({
    type: fc.constant('ball' as const),
    extra: fc.constantFrom('wide' as const, 'bye' as const, 'legBye' as const),
    extraRuns: fc.integer({ min: 0, max: 4 }),
  }),
  fc.record({
    type: fc.constant('ball' as const),
    extra: fc.constant('noBall' as const),
    batRuns: fc.integer({ min: 0, max: 6 }),
  }),
  fc.record({
    type: fc.constant('ball' as const),
    extra: fc.constant('noBall' as const),
    extraRuns: fc.integer({ min: 1, max: 4 }),
    noBallRunsKind: fc.constantFrom('bye' as const, 'legBye' as const),
  }),
  fc.constant<MatchEventInput>({
    type: 'ball',
    wicket: { kind: 'bowled', playerOutId: '@striker' },
  }),
);

function resolve(e: MatchEventInput, s: MatchState): MatchEventInput {
  if (e.type === 'ball' && e.wicket?.playerOutId === '@striker') {
    const striker = s.innings.at(-1)?.strikerId ?? 'none';
    return { ...e, wicket: { ...e.wicket, playerOutId: striker } };
  }
  return e;
}

function assertInvariants(s: MatchState): void {
  for (const inn of s.innings) {
    const batterRuns = Object.values(inn.batters).reduce((sum, b) => sum + b.runs, 0);
    const extras = Object.values(inn.extras).reduce((sum, x) => sum + x, 0);
    expect(inn.runs).toBe(batterRuns + extras);

    const bowlerBalls = Object.values(inn.bowlers).reduce((sum, b) => sum + b.legalBalls, 0);
    expect(bowlerBalls).toBe(inn.legalBalls);

    const limit = s.conditions.oversPerInnings! * s.conditions.ballsPerOver;
    expect(inn.legalBalls).toBeLessThanOrEqual(limit);
    expect(inn.wickets).toBeLessThan(s.conditions.playersPerSide);
  }
}

describe('engine invariants', () => {
  it('runs = batter runs + extras, balls never exceed the quota, wickets stay in range', () => {
    const c = conditions('t5', { maxOversPerBowler: null });
    fc.assert(
      fc.property(fc.array(ballArb, { minLength: 1, maxLength: 120 }), (balls) => {
        let s = createMatch(c);
        const step = (e: MatchEventInput): boolean => {
          const r = applyEvent(s, parseScoringEvent(resolve(e, s)));
          if (r.ok) s = r.value;
          return r.ok;
        };
        step({
          type: 'inningsStart',
          battingSide: 'home',
          strikerId: 'h1',
          nonStrikerId: 'h2',
          bowlerId: 'a1',
        });
        let nextBatter = 3;
        let bowlerToggle = 0;
        for (const b of balls) {
          const inn = s.innings.at(-1);
          if (!inn || inn.closed !== null || s.result) break;
          if (inn.bowlerId === null) {
            bowlerToggle = 1 - bowlerToggle;
            step({ type: 'bowlerChange', playerId: bowlerToggle ? 'a2' : 'a1' });
          }
          if (inn.strikerId === null || inn.nonStrikerId === null) {
            step({ type: 'batterIn', playerId: `h${nextBatter++}` });
            continue;
          }
          step(b);
          assertInvariants(s);
        }
      }),
      { numRuns: 300 },
    );
  });
});
