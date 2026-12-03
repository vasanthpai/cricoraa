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
