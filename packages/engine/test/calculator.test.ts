import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { getTournamentRulesPreset, parseTournamentRules } from '@cricoraa/schema';
import {
  aimMet,
  battingFirstNeed,
  chasingNeed,
  hypotheticalMatch,
  type NeedQuestion,
} from '../src/calculator';
import { standings, type StandingsMatch } from '../src/standings';
import type { MatchResult } from '../src/types';

const rules = getTournamentRulesPreset('standard');

/** A played 20-over match: `home` scored `hr` off `hb` balls, `away` scored `ar` off `ab`. */
function played(
  id: string,
  home: string,
  away: string,
  [hr, hb]: [number, number],
  [ar, ab]: [number, number],
): StandingsMatch {
  const inn = (r: number, b: number) => ({
    runs: r,
    legalBalls: b,
    allOut: false,
    quotaBalls: 120,
  });
  const result: MatchResult =
    hr > ar
      ? { kind: 'win', winner: 'home', margin: { type: 'runs', runs: hr - ar } }
      : { kind: 'win', winner: 'away', margin: { type: 'wickets', wickets: 5, ballsRemaining: 0 } };
  return {
    id,
    teams: { home, away },
    result,
    nrr: {
      home: { ballsPerOver: 6, batting: inn(hr, hb), bowling: inn(ar, ab) },
      away: { ballsPerOver: 6, batting: inn(ar, ab), bowling: inn(hr, hb) },
    },
    boundaries: { home: 0, away: 0 },
  };
}

/*
 * Hand-worked season. Before A v B:
 *   C beat D 160-120 and lost to B 140-150: 2 points, NRR (300 − 270) / 40 = +0.750.
 *   D beat A 150-140:                       A has 0 points, NRR −0.500.
 * If A beats B, A and C are both on 2 points and NRR decides.
 */
const season = [
  played('m1', 'C', 'D', [160, 120], [120, 120]),
  played('m2', 'D', 'A', [150, 120], [140, 120]),
  played('m3', 'B', 'C', [150, 120], [140, 120]),
];
const question = (over: Partial<NeedQuestion> = {}): NeedQuestion => ({
  rules,
  teamIds: ['A', 'B', 'C', 'D'],
  matches: season,
  fixture: { id: 'm4', teams: { home: 'A', away: 'B' } },
  side: 'home',
  aim: { above: 'C' },
  ballsPerOver: 6,
  quotaBalls: 120,
  ...over,
});

/** Does winning this way reach the aim? Recomputes the table the long way. */
function reaches(
  q: NeedQuestion,
  battingFirst: 'home' | 'away',
  first: [number, number],
  second: [number, number],
): boolean {
  const extra = hypotheticalMatch(q, battingFirst, first, second);
  const rows = standings(q.rules, q.teamIds, [...q.matches, extra], q.options);
  return aimMet(rows, q.fixture.teams[q.side], q.aim);
}

describe('battingFirstNeed', () => {
  it('finds the smallest winning margin, worked by hand', () => {
    // A scores 150 and wins by m: NRR (290 − (300 − m)) / 40 = (m − 10) / 40 > 0.75 → m ≥ 41.
    // At 40 runs the NRRs are equal, head-to-head can't separate them and no lots are drawn.
    const need = battingFirstNeed(question(), 150);
    expect(need).toEqual({ kind: 'margin', runs: 41 });
    expect(reaches(question(), 'home', [150, 120], [109, 120])).toBe(true);
    expect(reaches(question(), 'home', [150, 120], [110, 120])).toBe(false);
  });

  it('says any win is enough when a one-run win already does it', () => {
    // D: 2 points, NRR (270 − 300) / 40 = −0.750; a one-run win gives A −0.225.
    expect(battingFirstNeed(question({ aim: { above: 'D' } }), 150)).toEqual({ kind: 'anyWin' });
  });

  it("says it can't be done when even bowling them out for nothing isn't enough", () => {
    const noNrr = parseTournamentRules({
      ...rules,
      tieBreakers: ['headToHead', 'drawOfLots'],
    });
    expect(battingFirstNeed(question({ rules: noNrr }), 150)).toEqual({ kind: 'impossible' });
  });

  it('gives the same answer when the team is the away side', () => {
    const q = question({ fixture: { id: 'm4', teams: { home: 'B', away: 'A' } }, side: 'away' });
    expect(battingFirstNeed(q, 150)).toEqual({ kind: 'margin', runs: 41 });
  });

  it('works for a place: every team ends on 2 points, so A needs the second-best NRR', () => {
    const q = question({ aim: { place: 2 } });
    const need = battingFirstNeed(q, 160);
    expect(need.kind).toBe('margin');
    if (need.kind !== 'margin') return;
    expect(reaches(q, 'home', [160, 120], [160 - need.runs, 120])).toBe(true);
    expect(reaches(q, 'home', [160, 120], [161 - need.runs, 120])).toBe(false);
  });

  it('takes other assumed results into account', () => {
    // If C also beats D again in another match, no win is enough.
    const assumed = [...season, played('m5', 'C', 'D', [200, 120], [100, 120])];
    // C would have 4 points; a win gives A only 2.
    expect(battingFirstNeed(question({ matches: assumed }), 150)).toEqual({ kind: 'impossible' });
  });
});

describe('chasingNeed', () => {
  const first = { runs: 149, legalBalls: 120, allOut: false, quotaBalls: 120 };

  it('finds the slowest chase that still reaches the aim, worked by hand', () => {
    // A chases 150 in b balls: 1740 / (120 + b) − 299 / 40 > 0.75 → b ≤ 91 (15.1 overs).
    const need = chasingNeed(question(), first);
    expect(need).toEqual({ kind: 'chaseWithin', target: 150, balls: 91 });
    expect(reaches(question(), 'away', [149, 120], [150, 91])).toBe(true);
    expect(reaches(question(), 'away', [149, 120], [150, 92])).toBe(false);
  });

  it('says any win is enough when a last-ball chase does it', () => {
    expect(chasingNeed(question({ aim: { above: 'D' } }), first)).toEqual({
      kind: 'anyWin',
      target: 150,
    });
  });

  it("says it can't be done when even a one-ball chase isn't enough", () => {
    const huge = [...season, played('m5', 'C', 'B', [300, 120], [50, 120])];
    expect(chasingNeed(question({ matches: huge }), first)).toEqual({
      kind: 'impossible',
      target: 150,
    });
  });

  it('counts a first innings bowled out as the full quota', () => {
    const allOut = { runs: 149, legalBalls: 100, allOut: true, quotaBalls: 120 };
    expect(chasingNeed(question(), allOut)).toEqual({
      kind: 'chaseWithin',
      target: 150,
      balls: 91,
    });
  });
});

describe('aimMet', () => {
  const rows = standings(rules, ['A', 'B', 'C', 'D'], season);

  it('above a team means a strictly higher place', () => {
    // B and C: 2 points each; D 2 points too; A 0.
    expect(aimMet(rows, 'A', { above: 'D' })).toBe(false);
    expect(aimMet(rows, rows[0]!.teamId, { above: 'A' })).toBe(true);
  });

  it('a place counts only when no draw of lots could push the team out', () => {
    const level = standings(rules, ['A', 'B'], []);
    expect(level[0]!.levelWithNext).toBe(true);
    expect(aimMet(level, 'A', { place: 1 })).toBe(false);
    expect(aimMet(level, 'A', { place: 2 })).toBe(true);
  });
});

describe('calculator against a brute-force search', () => {
  const teams = ['A', 'B', 'C', 'D', 'E'];
  const score = fc.tuple(fc.integer({ min: 60, max: 220 }), fc.integer({ min: 60, max: 120 }));
  const season = fc.array(
    fc
      .record({
        pair: fc.uniqueArray(fc.constantFrom(...teams), { minLength: 2, maxLength: 2 }),
        home: score,
        away: score,
      })
      .filter(({ home, away }) => home[0] !== away[0]),
    { maxLength: 8 },
  );
  const aim = fc.oneof(
    fc.constantFrom(...teams.slice(1)).map((above) => ({ above })),
    fc.integer({ min: 1, max: 4 }).map((place) => ({ place })),
  );
  const build = (s: { pair: string[]; home: [number, number]; away: [number, number] }[]) =>
    s.map((m, i) => played(`p${i}`, m.pair[0]!, m.pair[1]!, m.home, m.away));

  it('batting first: the margin found is the smallest that works', () => {
    fc.assert(
      fc.property(season, aim, fc.integer({ min: 20, max: 200 }), (s, a, runs) => {
        const q = question({
          teamIds: teams,
          matches: build(s),
          fixture: { id: 'x', teams: { home: 'A', away: 'B' } },
          aim: a,
        });
        const works = (m: number) => reaches(q, 'home', [runs, 120], [runs - m, 120]);
        const smallest = [...Array(runs).keys()].map((i) => i + 1).find(works);
        const need = battingFirstNeed(q, runs);
        if (smallest === undefined) expect(need).toEqual({ kind: 'impossible' });
        else if (smallest === 1) expect(need).toEqual({ kind: 'anyWin' });
        else expect(need).toEqual({ kind: 'margin', runs: smallest });
      }),
      { numRuns: 300 },
    );
  });

  it('chasing: the balls found are the most that work', () => {
    fc.assert(
      fc.property(season, aim, fc.integer({ min: 20, max: 200 }), (s, a, runs) => {
        const q = question({
          teamIds: teams,
          matches: build(s),
          fixture: { id: 'x', teams: { home: 'B', away: 'A' } },
          side: 'away',
          aim: a,
        });
        const works = (b: number) => reaches(q, 'home', [runs, 120], [runs + 1, b]);
        const balls = [...Array(120).keys()].map((i) => 120 - i);
        const most = balls.find(works);
        const need = chasingNeed(q, { runs, legalBalls: 120, allOut: false, quotaBalls: 120 });
        if (most === undefined) expect(need.kind).toBe('impossible');
        else if (most === 120) expect(need.kind).toBe('anyWin');
        else expect(need).toEqual({ kind: 'chaseWithin', target: runs + 1, balls: most });
      }),
      { numRuns: 300 },
    );
  });
});
