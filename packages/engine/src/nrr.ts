import type { TeamSide } from '@cricoraa/schema';
import type { InningsState, MatchState } from './types';

/**
 * Net run rate.
 *
 * NRR = (total runs scored / total overs faced) − (total runs conceded / total overs bowled)
 *
 * Rules implemented:
 * - Work in balls, never decimal overs ("3.4" overs is 22 balls, not 3.4).
 * - A side bowled out is treated as having faced its full quota of overs.
 * - Matches with no result are excluded by the caller.
 */
export interface NrrInnings {
  runs: number;
  legalBalls: number;
  allOut: boolean;
  /** Full quota of balls for this innings (revised quota for rain-reduced matches). */
  quotaBalls: number | null;
}

export interface NrrMatch {
  ballsPerOver: number;
  batting: NrrInnings;
  bowling: NrrInnings;
}

export function nrrBalls(inn: NrrInnings): number {
  return inn.allOut && inn.quotaBalls !== null ? inn.quotaBalls : inn.legalBalls;
}

export function netRunRate(matches: readonly NrrMatch[]): number {
  let runsFor = 0;
  let oversFor = 0;
  let runsAgainst = 0;
  let oversAgainst = 0;
  for (const m of matches) {
    runsFor += m.batting.runs;
    oversFor += nrrBalls(m.batting) / m.ballsPerOver;
    runsAgainst += m.bowling.runs;
    oversAgainst += nrrBalls(m.bowling) / m.ballsPerOver;
  }
  const scoringRate = oversFor === 0 ? 0 : runsFor / oversFor;
  const concedingRate = oversAgainst === 0 ? 0 : runsAgainst / oversAgainst;
  return scoringRate - concedingRate;
}

/** NRR shown to 3 decimal places with a sign, e.g. "+1.254". */
export function formatNrr(nrr: number): string {
  const rounded = Math.round(nrr * 1000) / 1000;
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(3)}`;
}

/**
 * One match's NRR figures from one side's point of view, or `null` if the match doesn't count:
 * unfinished, no result, or decided off the field (walkover, forfeit, awarded).
 *
 * - Only the main innings count; super overs are left out.
 * - The quota is the innings' balls limit, so rain-revised overs are used.
 * - Against a revised target, the side batting first is counted as scoring `target − 1` off the
 *   chase's revised overs (ICC playing regulations), not what it actually scored.
 * - A side that concedes is counted as facing its full quota.
 */
export function nrrOf(state: MatchState, side: TeamSide): NrrMatch | null {
  const result = state.result;
  if (result === null || result.kind === 'noResult') return null;
  if (result.kind === 'win' && result.margin.type === 'awarded') return null;

  const [first, second] = state.innings.filter((i) => i.superOver === null);
  if (!first) return null;

  const figures = new Map<TeamSide, NrrInnings>();
  figures.set(first.battingSide, inningsFigures(first));
  if (second) {
    figures.set(second.battingSide, inningsFigures(second));
    if (second.targetRevised && second.target !== null && second.ballsLimit !== null) {
      figures.set(first.battingSide, {
        runs: second.target - 1,
        legalBalls: second.ballsLimit,
        allOut: false,
        quotaBalls: second.ballsLimit,
      });
    }
  }
  const none: NrrInnings = { runs: 0, legalBalls: 0, allOut: false, quotaBalls: null };
  const otherSide: TeamSide = side === 'home' ? 'away' : 'home';
  return {
    ballsPerOver: state.conditions.ballsPerOver,
    batting: figures.get(side) ?? none,
    bowling: figures.get(otherSide) ?? none,
  };
}

function inningsFigures(inn: InningsState): NrrInnings {
  return {
    runs: inn.runs,
    legalBalls: inn.legalBalls,
    allOut: inn.closed === 'allOut' || inn.closed === 'conceded',
    quotaBalls: inn.ballsLimit,
  };
}
