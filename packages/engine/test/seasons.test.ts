import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, type TeamSide } from '@cricoraa/schema';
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
