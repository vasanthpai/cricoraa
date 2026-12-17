import { teamScores } from '../live/preview';
import type { Fixture } from './api';

export type Overview = {
  played: number;
  total: number;
  /** The first live match and its latest innings score. */
  live: { fixtureId: string; title: string; score: string | null } | null;
  /** Matches today not started yet with nobody sent a scorer link. */
  scorersToSet: number;
};

export type OverviewFixture = Pick<
  Fixture,
  | 'id'
  | 'status'
  | 'home_team_id'
  | 'away_team_id'
  | 'assigned_scorer_id'
  | 'scheduled_at'
  | 'state'
>;

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The figures on the tournament's stats cards (ADR 0020). `now` is passed in for testing. */
export function overview(
  fixtures: readonly OverviewFixture[],
  teamName: (id: string) => string,
  now: Date,
): Overview {
  const live = fixtures.find((f) => f.status === 'live');
  const liveNames = live && {
    home: teamName(live.home_team_id),
    away: teamName(live.away_team_id),
  };
  return {
    played: fixtures.filter((f) => f.status === 'completed').length,
    total: fixtures.length,
    live:
      live && liveNames
        ? {
            fixtureId: live.id,
            title: `${liveNames.home} v ${liveNames.away}`,
            score: teamScores({ ...liveNames, state: live.state }).at(-1) ?? null,
          }
        : null,
    scorersToSet: fixtures.filter(
      (f) =>
        f.status === 'scheduled' &&
        f.assigned_scorer_id === null &&
        f.scheduled_at !== null &&
        sameDay(new Date(f.scheduled_at), now),
    ).length,
  };
}
