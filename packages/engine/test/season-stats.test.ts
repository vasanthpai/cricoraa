import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  getTournamentRulesPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type PlayingConditionsInput,
} from '@cricoraa/schema';
import { leaderboard, tournamentStats, type StatsMatch } from '../src/stats';

/**
 * Golden leaderboards: every match of a real season, replayed ball by ball through
 * `tournamentStats`, must give the season's published most-runs and most-wickets tables.
 * Matches come from Cricsheet; the tables from the sources named in each file.
 * Add a season with `pnpm golden:import stats` (docs/testing.md).
 */
interface PublishedRow {
  player: string;
  name: string;
  runs?: number;
  wickets?: number;
}
interface SeasonStatsCase {
  name: string;
  published: { source: string; mostRuns: PublishedRow[]; mostWickets: PublishedRow[] };
  matches: {
    source: string;
    teams: { home: string; away: string };
    conditions: PlayingConditionsInput;
    events: MatchEventInput[];
  }[];
}

const dir = new URL('./golden/season-stats/', import.meta.url);
const seasons = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as SeasonStatsCase);

const weights = getTournamentRulesPreset('standard').awards.impact;

/** Highest first, then by name: the order the published tables give level players varies. */
const ordered = (rows: [string, number][]) =>
  [...rows].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

describe('golden leaderboards', () => {
  it('has at least three seasons', () => {
    expect(seasons.length).toBeGreaterThanOrEqual(3);
  });

  it.each(seasons.map((s) => [s.name, s] as const))('%s', (_name, season) => {
    const matches: StatsMatch[] = season.matches.map((m) => ({
      id: m.source,
      teams: m.teams,
      conditions: parsePlayingConditions(m.conditions),
      events: m.events.map(parseMatchEvent),
    }));
    const r = tournamentStats(matches, weights);
    if (!r.ok) throw new Error(r.error.message);
    const { players } = r.value;

    for (const [kind, published] of [
      ['runs', season.published.mostRuns],
      ['wickets', season.published.mostWickets],
    ] as const) {
      const expected = published.map((row): [string, number] => [row.player, row[kind]!]);
      const lowest = Math.min(...expected.map(([, value]) => value));
      // Everyone at or above the table's lowest figure: a tie at the bottom is listed in full.
      const ours = leaderboard(players, kind, { limit: players.length })
        .filter((row) => row.value >= lowest)
        .map((row): [string, number] => [row.playerId, row.value]);
      expect(ordered(ours), `${season.name}: most ${kind}`).toEqual(ordered(expected));
    }
  });
});
