import type { TeamSide } from '@cricoraa/schema';
import type { NrrInnings } from './nrr';
import {
  standings,
  type StandingsMatch,
  type StandingsOptions,
  type StandingsRow,
} from './standings';
import type { MatchResult } from './types';

/** What a team is aiming for: to finish above another team, or in the top `place`. */
export type StandingsAim = { above: string } | { place: number };

/** One question for the match calculator: what does `side` need from this fixture? */
export interface NeedQuestion {
  rules: Parameters<typeof standings>[0];
  teamIds: readonly string[];
  /** Results that count so far, plus any the user assumes for other fixtures. */
  matches: readonly StandingsMatch[];
  options?: StandingsOptions;
  fixture: { id: string; teams: Record<TeamSide, string> };
  side: TeamSide;
  aim: StandingsAim;
  ballsPerOver: number;
  /** Legal balls per innings in this fixture. */
  quotaBalls: number;
}

export type BattingFirstNeed =
  | { kind: 'anyWin' }
  /** Win by at least this many runs. */
  | { kind: 'margin'; runs: number }
  /** Even bowling the other side out for nothing isn't enough. */
  | { kind: 'impossible' };

export type ChasingNeed =
  | { kind: 'anyWin'; target: number }
  /** Reach the target in this many legal balls or fewer. */
  | { kind: 'chaseWithin'; target: number; balls: number }
  /** Even reaching the target off the first ball isn't enough. */
  | { kind: 'impossible'; target: number };

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/**
 * Has the team reached its aim in this table? A place shared with teams below the line doesn't
 * count, because a draw of lots could still push the team out.
 */
export function aimMet(rows: readonly StandingsRow[], teamId: string, aim: StandingsAim): boolean {
  const row = rows.find((r) => r.teamId === teamId);
  if (!row) return false;
  if ('above' in aim) {
    const rival = rows.find((r) => r.teamId === aim.above);
    return rival !== undefined && row.position < rival.position;
  }
  const lastShared = rows.reduce((last, r, i) => (r.position === row.position ? i : last), -1);
  return lastShared < aim.place;
}

/**
 * The fixture as if it had been played: `battingFirst` scored `first` (runs, legal balls) and the
 * other side `second`, neither bowled out. The higher score wins.
 */
export function hypotheticalMatch(
  q: Pick<NeedQuestion, 'fixture' | 'ballsPerOver' | 'quotaBalls'>,
  battingFirst: TeamSide,
  first: readonly [number, number] | NrrInnings,
  second: readonly [number, number],
): StandingsMatch {
  const chasing = other(battingFirst);
  const firstInnings: NrrInnings = Array.isArray(first)
    ? { runs: first[0], legalBalls: first[1], allOut: false, quotaBalls: q.quotaBalls }
    : (first as NrrInnings);
  const secondInnings: NrrInnings = {
    runs: second[0],
    legalBalls: second[1],
    allOut: false,
    quotaBalls: q.quotaBalls,
  };
  const result: MatchResult =
    firstInnings.runs > secondInnings.runs
      ? {
          kind: 'win',
          winner: battingFirst,
          margin: { type: 'runs', runs: firstInnings.runs - secondInnings.runs },
        }
      : secondInnings.runs > firstInnings.runs
        ? {
            kind: 'win',
            winner: chasing,
            margin: {
              type: 'wickets',
              wickets: 1,
              ballsRemaining: q.quotaBalls - secondInnings.legalBalls,
            },
          }
        : { kind: 'tie' };
  const figures = (batting: NrrInnings, bowling: NrrInnings) => ({
    ballsPerOver: q.ballsPerOver,
    batting,
    bowling,
  });
  return {
    id: q.fixture.id,
    teams: q.fixture.teams,
    result,
    nrr: {
      [battingFirst]: figures(firstInnings, secondInnings),
      [chasing]: figures(secondInnings, firstInnings),
    } as StandingsMatch['nrr'],
    boundaries: { home: 0, away: 0 },
  };
}

/** The table with the hypothetical result added, recomputed by the same `standings()`. */
function reaches(q: NeedQuestion, match: StandingsMatch): boolean {
  const others = q.matches.filter((m) => m.id !== q.fixture.id);
  const rows = standings(q.rules, q.teamIds, [...others, match], q.options);
  return aimMet(rows, q.fixture.teams[q.side], q.aim);
}

/**
 * Batting first and scoring `score` in the full quota, the smallest winning margin in runs that
 * reaches the aim. A bigger margin never hurts the team's place (its NRR rises and the other
 * side's falls), so a binary search finds it.
 */
export function battingFirstNeed(q: NeedQuestion, score: number): BattingFirstNeed {
  const wins = (margin: number) =>
    reaches(q, hypotheticalMatch(q, q.side, [score, q.quotaBalls], [score - margin, q.quotaBalls]));
  if (score < 1 || !wins(score)) return { kind: 'impossible' };
  if (wins(1)) return { kind: 'anyWin' };
  let fails = 1;
  let enough = score;
  while (enough - fails > 1) {
    const mid = Math.floor((fails + enough) / 2);
    if (wins(mid)) enough = mid;
    else fails = mid;
  }
  return { kind: 'margin', runs: enough };
}

/**
 * Chasing after the other side made `first`, the most legal balls the chase can take and still
 * reach the aim. The chase is taken to end exactly on the target.
 */
export function chasingNeed(q: NeedQuestion, first: NrrInnings): ChasingNeed {
  const target = first.runs + 1;
  const wins = (balls: number) =>
    reaches(q, hypotheticalMatch(q, other(q.side), first, [target, balls]));
  if (!wins(1)) return { kind: 'impossible', target };
  if (wins(q.quotaBalls)) return { kind: 'anyWin', target };
  let enough = 1;
  let fails = q.quotaBalls;
  while (fails - enough > 1) {
    const mid = Math.floor((fails + enough) / 2);
    if (wins(mid)) enough = mid;
    else fails = mid;
  }
  return { kind: 'chaseWithin', target, balls: enough };
}
