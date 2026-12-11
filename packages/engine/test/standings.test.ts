import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, parseTournamentRules } from '@cricoraa/schema';
import { standings, standingsMatch, type StandingsMatch } from '../src/standings';
import type { MatchResult } from '../src/types';
import { conditions, dot, play, repeat, runs, start } from './helpers';

const rules = getTournamentRulesPreset('standard');

/** A played match: `home` scored `hr` off `hb` balls, `away` scored `ar` off `ab` (20 overs). */
function played(
  id: string,
  home: string,
  away: string,
  result: MatchResult,
  [hr, hb]: [number, number] = [150, 120],
  [ar, ab]: [number, number] = [140, 120],
  boundaries = { home: 0, away: 0 },
): StandingsMatch {
  const inn = (r: number, b: number) => ({
    runs: r,
    legalBalls: b,
    allOut: false,
    quotaBalls: 120,
  });
  return {
    id,
    teams: { home, away },
    result,
    nrr: {
      home: { ballsPerOver: 6, batting: inn(hr, hb), bowling: inn(ar, ab) },
      away: { ballsPerOver: 6, batting: inn(ar, ab), bowling: inn(hr, hb) },
    },
    boundaries,
  };
}
const homeWin: MatchResult = { kind: 'win', winner: 'home', margin: { type: 'runs', runs: 10 } };
const awayWin: MatchResult = {
  kind: 'win',
  winner: 'away',
  margin: { type: 'wickets', wickets: 5, ballsRemaining: 6 },
};
const noResult = (id: string, home: string, away: string): StandingsMatch => ({
  id,
  teams: { home, away },
  result: { kind: 'noResult' },
  nrr: { home: null, away: null },
  boundaries: { home: 0, away: 0 },
});

describe('standings', () => {
  it('counts played, won, lost, no result and points', () => {
    const table = standings(
      rules,
      ['A', 'B', 'C'],
      [played('1', 'A', 'B', homeWin), played('2', 'B', 'C', homeWin), noResult('3', 'A', 'C')],
    );
    expect(table.map((r) => [r.teamId, r.played, r.won, r.lost, r.noResult, r.points])).toEqual([
      ['A', 2, 1, 0, 1, 3],
      ['B', 2, 1, 1, 0, 2],
      ['C', 2, 0, 1, 1, 1],
    ]);
  });

  it('ignores matches not finished yet', () => {
    const pending: StandingsMatch = { ...played('1', 'A', 'B', homeWin), result: null };
    const table = standings(rules, ['A', 'B'], [pending]);
    expect(table.every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });

  it('a tie is a point each; a super-over win is a full win', () => {
    const table = standings(
      rules,
      ['A', 'B', 'C'],
      [
        played('1', 'A', 'B', { kind: 'tie' }, [150, 120], [150, 120]),
        played(
          '2',
          'B',
          'C',
          { kind: 'win', winner: 'away', margin: { type: 'superOver', round: 1 } },
          [150, 120],
          [150, 120],
        ),
      ],
    );
    const by = Object.fromEntries(table.map((r) => [r.teamId, r]));
    expect([by.A!.tied, by.A!.points]).toEqual([1, 1]);
    expect([by.B!.tied, by.B!.lost, by.B!.points]).toEqual([1, 1, 1]);
    expect([by.C!.won, by.C!.points]).toEqual([1, 2]);
  });

  it('walkovers use the awarded points and stay out of NRR', () => {
    const noShow = parseTournamentRules({
      schemaVersion: 1,
      name: 'x',
      points: { awardedLoss: -1 },
    });
    const walkover: StandingsMatch = {
      id: '1',
      teams: { home: 'A', away: 'B' },
      result: { kind: 'win', winner: 'home', margin: { type: 'awarded', reason: 'walkover' } },
      nrr: { home: null, away: null },
      boundaries: { home: 0, away: 0 },
    };
    const table = standings(noShow, ['A', 'B'], [walkover]);
    expect(table.map((r) => [r.teamId, r.won, r.lost, r.points, r.nrr, r.ballsFor])).toEqual([
      ['A', 1, 0, 2, 0, 0],
      ['B', 0, 1, -1, 0, 0],
    ]);
  });

  it('aggregates NRR across matches and says why a level team is higher', () => {
    // A, B and C all finish on 2 points; NRR orders them.
    const table = standings(
      rules,
      ['A', 'B', 'C'],
      [
        played('1', 'A', 'C', homeWin, [150, 120], [140, 120]),
        played('2', 'A', 'B', awayWin, [100, 120], [101, 60]),
        played('3', 'C', 'B', homeWin, [120, 120], [119, 120]),
      ],
    );
    expect(table.map((r) => r.teamId)).toEqual(['B', 'C', 'A']);
    expect(table.map((r) => r.points)).toEqual([2, 2, 2]);
    const [b, c, a] = table;
    expect(b!.nrr).toBeCloseTo(220 / 30 - 220 / 40, 10);
    expect(c!.nrr).toBeCloseTo(260 / 40 - 269 / 40, 10);
    expect(a!.nrr).toBeCloseTo(250 / 40 - 241 / 30, 10);
    expect(b!.aboveNext?.by).toBe('nrr');
    expect(b!.aboveNext!.value).toBeCloseTo(b!.nrr, 10);
    expect(b!.aboveNext!.nextValue).toBeCloseTo(c!.nrr, 10);
    expect(c!.aboveNext?.by).toBe('nrr');
    expect(a!.aboveNext).toBeNull();
    expect([a!.runsFor, a!.ballsFor, a!.runsAgainst, a!.ballsAgainst]).toEqual([
      250, 240, 241, 180,
    ]);
    expect(table.map((r) => r.position)).toEqual([1, 2, 3]);
  });

  it('head-to-head level among all three falls through to NRR', () => {
    const h2h = parseTournamentRules({
      schemaVersion: 1,
      name: 'h2h',
      tieBreakers: ['headToHead', 'nrr'],
    });
    // A beat B, C beat A, B beat C: one win each.
    const level = standings(
      h2h,
      ['A', 'B', 'C'],
      [
        played('1', 'A', 'B', homeWin, [150, 120], [149, 120]),
        played('2', 'C', 'A', homeWin, [300, 120], [100, 120]),
        played('3', 'C', 'B', awayWin, [100, 120], [101, 120]),
      ],
    );
    expect(level.map((r) => r.points)).toEqual([2, 2, 2]);
    expect(level[0]!.teamId).toBe('C');
    expect(level[0]!.aboveNext?.by).toBe('nrr');
  });

  it('head-to-head separates two teams level on points', () => {
    const h2h = parseTournamentRules({
      schemaVersion: 1,
      name: 'h2h',
      tieBreakers: ['headToHead', 'nrr'],
    });
    // C wins 3 of 4. B beat A, but A has the much better NRR; both finish on 2 points.
    const table = standings(
      h2h,
      ['A', 'B', 'C'],
      [
        played('1', 'A', 'B', awayWin, [150, 120], [151, 119]),
        played('2', 'A', 'C', homeWin, [250, 120], [100, 120]),
        played('3', 'C', 'A', homeWin, [101, 120], [100, 120]),
        played('4', 'B', 'C', awayWin, [100, 120], [101, 110]),
        played('5', 'C', 'B', homeWin, [200, 120], [100, 120]),
      ],
    );
    expect(table.map((r) => [r.teamId, r.points])).toEqual([
      ['C', 6],
      ['B', 2],
      ['A', 2],
    ]);
    expect(table[2]!.nrr).toBeGreaterThan(table[1]!.nrr);
    expect(table[1]!.aboveNext).toEqual({ by: 'headToHead', value: 2, nextValue: 0 });
  });

  it('wins before NRR in the ICC preset', () => {
    const icc = getTournamentRulesPreset('icc');
    const table = standings(
      icc,
      ['A', 'B', 'C', 'D'],
      [
        // A: 1 win + 2 no results = 4 points. B: 2 wins = 4 points, terrible NRR.
        played('1', 'A', 'C', homeWin, [300, 120], [100, 120]),
        noResult('2', 'A', 'D'),
        noResult('3', 'A', 'C'),
        played('4', 'B', 'C', homeWin, [101, 120], [100, 120]),
        played('5', 'B', 'D', homeWin, [101, 120], [100, 120]),
      ],
    );
    expect(table[0]!.teamId).toBe('B');
    expect(table[0]!.aboveNext).toEqual({ by: 'wins', value: 2, nextValue: 1 });
    // The standard preset puts NRR first instead.
    const matches = [
      played('1', 'A', 'C', homeWin, [300, 120], [100, 120]),
      noResult('2', 'A', 'D'),
      noResult('3', 'A', 'C'),
      played('4', 'B', 'C', homeWin, [101, 120], [100, 120]),
      played('5', 'B', 'D', homeWin, [101, 120], [100, 120]),
    ];
    expect(standings(rules, ['A', 'B', 'C', 'D'], matches)[0]!.teamId).toBe('A');
  });

  it('level after everything: shared place until the organizer records a draw', () => {
    const lots = parseTournamentRules({
      schemaVersion: 1,
      name: 'x',
      tieBreakers: ['nrr', 'drawOfLots'],
    });
    const matches = [noResult('1', 'A', 'B')];
    const level = standings(lots, ['A', 'B', 'C'], matches);
    expect(level.map((r) => [r.teamId, r.position, r.levelWithNext])).toEqual([
      ['A', 1, true],
      ['B', 1, false],
      ['C', 3, false],
    ]);

    const drawn = standings(lots, ['A', 'B', 'C'], matches, { draws: [['B', 'A']] });
    expect(drawn.map((r) => [r.teamId, r.position])).toEqual([
      ['B', 1],
      ['A', 2],
      ['C', 3],
    ]);
    expect(drawn[0]!.aboveNext?.by).toBe('drawOfLots');
  });

  it('boundary count as a tie-breaker', () => {
    const bc = parseTournamentRules({
      schemaVersion: 1,
      name: 'x',
      tieBreakers: ['boundaryCount'],
    });
    const table = standings(
      bc,
      ['A', 'B'],
      [played('1', 'A', 'B', { kind: 'tie' }, [150, 120], [150, 120], { home: 10, away: 12 })],
    );
    expect(table[0]!.teamId).toBe('B');
    expect(table[0]!.aboveNext).toEqual({ by: 'boundaryCount', value: 12, nextValue: 10 });
  });

  it('standingsMatch builds the row input from a replayed match', () => {
    const c = conditions('t5', { oversPerInnings: 1, playersPerSide: 3, maxOversPerBowler: 1 });
    const s = play(c, [
      start('home'),
      runs(4, true),
      ...repeat(5, dot),
      start('away'),
      runs(6, true),
    ]);
    const m = standingsMatch('m1', { home: 'Lions', away: 'Tigers' }, s);
    expect(m.result).toMatchObject({ kind: 'win', winner: 'away' });
    expect(m.boundaries).toEqual({ home: 1, away: 1 });
    expect(m.nrr.away?.batting.runs).toBe(6);
    const table = standings(rules, ['Lions', 'Tigers'], [m]);
    expect(table.map((r) => [r.teamId, r.points])).toEqual([
      ['Tigers', 2],
      ['Lions', 0],
    ]);
  });
});
