import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, type TeamSide } from '@cricoraa/schema';
import {
  knockoutEntrants,
  knockoutMatches,
  knockoutOutcome,
  qualifiers,
  teamInPlace,
  throughPlaces,
  type KnockoutOutcome,
} from '../src/knockout';
import { standings, type StandingsMatch } from '../src/standings';
import type { MatchResult } from '../src/types';
import type { SeasonCase, SeasonMatch } from './golden/seasons';

/**
 * Golden points tables: every league match of a real season, fed to `standings`, must give the
 * table as published (positions, results, points and NRR to 3 decimals). Matches and NRR
 * figures come from Cricsheet; the tables from the sources named in each file.
 * Add a season with `pnpm golden:import season` (docs/testing.md).
 */
const dir = new URL('./golden/seasons/', import.meta.url);
const seasons = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as SeasonCase);

function toStandingsMatch(m: SeasonMatch, ballsPerOver: number): StandingsMatch {
  const sideOf = (team: string): TeamSide => (team === m.home ? 'home' : 'away');
  let result: MatchResult;
  if ('noResult' in m.result) result = { kind: 'noResult' };
  else if ('tie' in m.result) result = { kind: 'tie' };
  else result = { kind: 'win', winner: sideOf(m.result.winner), margin: { type: 'runs', runs: 0 } };
  const nrr = (team: string) => {
    const f = m.nrr[team];
    return f ? { ballsPerOver, batting: f.batting, bowling: f.bowling } : null;
  };
  return {
    id: m.source,
    teams: { home: m.home, away: m.away },
    result,
    nrr: { home: nrr(m.home), away: nrr(m.away) },
    boundaries: { home: m.boundaries[m.home] ?? 0, away: m.boundaries[m.away] ?? 0 },
  };
}

describe('golden points tables', () => {
  it('has at least ten seasons', () => {
    expect(seasons.length).toBeGreaterThanOrEqual(10);
  });

  it.each(seasons.map((s) => [s.name, s] as const))('%s', (_name, season) => {
    const teams = season.published.table.map((r) => r.team);
    const table = standings(
      getTournamentRulesPreset('standard'),
      [...teams].sort(),
      season.matches.map((m) => toStandingsMatch(m, season.ballsPerOver)),
    );
    const ours = table.map((r) => ({
      team: r.teamId,
      played: r.played,
      won: r.won,
      lost: r.lost,
      noResult: r.noResult,
      points: r.points,
      nrr: Math.round(r.nrr * 1000) / 1000,
    }));
    expect(ours).toEqual(season.published.table);
  });
});

/**
 * Golden playoffs: from our own league table, the app must pair the teams as the real playoffs
 * did, match by match, and end with the real champion. Each line is the published result,
 * winner first, in playing order.
 */
const PLAYOFFS: Record<string, [string, string][]> = {
  'Indian Premier League 2017': [
    ['Rising Pune Supergiant', 'Mumbai Indians'],
    ['Kolkata Knight Riders', 'Sunrisers Hyderabad'],
    ['Mumbai Indians', 'Kolkata Knight Riders'],
    ['Mumbai Indians', 'Rising Pune Supergiant'],
  ],
  'Indian Premier League 2020': [
    ['Mumbai Indians', 'Delhi Capitals'],
    ['Sunrisers Hyderabad', 'Royal Challengers Bangalore'],
    ['Delhi Capitals', 'Sunrisers Hyderabad'],
    ['Mumbai Indians', 'Delhi Capitals'],
  ],
  'Indian Premier League 2021': [
    ['Chennai Super Kings', 'Delhi Capitals'],
    ['Kolkata Knight Riders', 'Royal Challengers Bangalore'],
    ['Kolkata Knight Riders', 'Delhi Capitals'],
    ['Chennai Super Kings', 'Kolkata Knight Riders'],
  ],
  'Indian Premier League 2022': [
    ['Gujarat Titans', 'Rajasthan Royals'],
    ['Royal Challengers Bangalore', 'Lucknow Super Giants'],
    ['Rajasthan Royals', 'Royal Challengers Bangalore'],
    ['Gujarat Titans', 'Rajasthan Royals'],
  ],
  'Indian Premier League 2024': [
    ['Kolkata Knight Riders', 'Sunrisers Hyderabad'],
    ['Rajasthan Royals', 'Royal Challengers Bengaluru'],
    ['Sunrisers Hyderabad', 'Rajasthan Royals'],
    ['Kolkata Knight Riders', 'Sunrisers Hyderabad'],
  ],
  'Pakistan Super League 2019': [
    ['Quetta Gladiators', 'Peshawar Zalmi'],
    ['Islamabad United', 'Karachi Kings'],
    ['Peshawar Zalmi', 'Islamabad United'],
    ['Quetta Gladiators', 'Peshawar Zalmi'],
  ],
  'Pakistan Super League 2023': [
    ['Multan Sultans', 'Lahore Qalandars'],
    ['Peshawar Zalmi', 'Islamabad United'],
    ['Lahore Qalandars', 'Peshawar Zalmi'],
    ['Lahore Qalandars', 'Multan Sultans'],
  ],
};

describe('golden playoffs', () => {
  it.each(Object.entries(PLAYOFFS))('%s', (name, published) => {
    const season = seasons.find((s) => s.name === name)!;
    const rules = getTournamentRulesPreset('standard');
    const table = standings(
      rules,
      season.published.table.map((r) => r.team).sort(),
      season.matches.map((m) => toStandingsMatch(m, season.ballsPerOver)),
    );
    const settings = { format: 'playoffs', thirdPlace: false } as const;
    const matches = knockoutMatches(4, settings);
    const places = knockoutEntrants(throughPlaces(1, { perGroup: 4, bestNext: 0 }), matches);
    const entrants = qualifiers(rules, [table], places).teams;

    const outcomes = new Map<string, KnockoutOutcome | null>();
    for (const [i, match] of matches.entries()) {
      const home = teamInPlace(match.home, entrants, outcomes)!;
      const away = teamInPlace(match.away, entrants, outcomes)!;
      const [winner, loser] = published[i]!;
      expect([home, away].sort()).toEqual([winner, loser].sort());
      const result: MatchResult = {
        kind: 'win',
        winner: winner === home ? 'home' : 'away',
        margin: { type: 'runs', runs: 1 },
      };
      const rest = { ifTied: 'superOver', ifNoResult: 'higherPlaced' } as const;
      outcomes.set(match.key, knockoutOutcome(result, { home, away }, rest));
    }
    expect(outcomes.get('F')!.winner).toBe(published.at(-1)![0]);
  });
});
