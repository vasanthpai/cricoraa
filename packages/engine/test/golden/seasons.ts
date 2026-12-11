/**
 * Cricsheet season → golden points table. A season file holds each league match's result and
 * NRR figures, worked out from the Cricsheet data alone (never from the engine), and the
 * table as published at the end of the league stage. The test feeds the matches to
 * `standings` and compares.
 *
 * NRR figures follow the ICC playing regulations: balls, not decimal overs; an all-out side
 * counts its full quota; super overs left out; in a match with fewer overs in the chase, the
 * side batting first is counted as scoring target − 1 off the chase's overs.
 */
import type { CricsheetMatch } from './cricsheet';

export interface SeasonInnings {
  runs: number;
  legalBalls: number;
  allOut: boolean;
  quotaBalls: number;
}

export interface SeasonMatch {
  /** Cricsheet match id, or `added` for a match Cricsheet doesn't have (abandoned, no ball). */
  source: string;
  date: string;
  home: string;
  away: string;
  result: { winner: string } | { tie: true } | { noResult: true };
  /** NRR figures for each team, keyed by team name; empty when the match doesn't count. */
  nrr: Record<string, { batting: SeasonInnings; bowling: SeasonInnings }>;
  boundaries: Record<string, number>;
}

export interface PublishedRow {
  team: string;
  played: number;
  won: number;
  lost: number;
  noResult: number;
  points: number;
  nrr: number;
}

export interface SeasonCase {
  name: string;
  /** Where the published table came from. */
  /** `corrections`: any published figure we changed, and the evidence for it. */
  published: { source: string; corrections?: string; table: PublishedRow[] };
  ballsPerOver: number;
  matches: SeasonMatch[];
}

function ballsOf(overs: number, bpo: number): number {
  const whole = Math.floor(overs);
  return whole * bpo + Math.round((overs - whole) * 10);
}

/** One league match. `null` for playoff matches. */
export function summariseMatch(m: CricsheetMatch, source: string): SeasonMatch | null {
  const info = m.info as CricsheetMatch['info'] & {
    event?: { stage?: string };
    season?: string | number;
  };
  if (info.event?.stage) return null;
  const bpo = info.balls_per_over ?? 6;
  const fullBalls = (info.overs ?? 20) * bpo;
  const [home, away] = info.teams as [string, string];
  const o = info.outcome;
  const result: SeasonMatch['result'] =
    o.result === 'no result'
      ? { noResult: true }
      : o.result === 'tie'
        ? o.eliminator
          ? { winner: o.eliminator }
          : { tie: true }
        : { winner: o.winner! };

  const main = (m.innings ?? []).filter((i) => !i.super_over);
  const innings = main.map((inn) => {
    let runs = 0;
    let legalBalls = 0;
    let wickets = 0;
    let boundaries = 0;
    const retiredHurt = new Set<string>();
    for (const over of inn.overs ?? []) {
      for (const d of over.deliveries) {
        retiredHurt.delete(d.batter);
        retiredHurt.delete(d.non_striker);
        runs += d.runs.total;
        if (!d.extras?.wides && !d.extras?.noballs) legalBalls += 1;
        if ((d.runs.batter === 4 || d.runs.batter === 6) && !d.runs.non_boundary) boundaries += 1;
        for (const w of d.wickets ?? []) {
          if (w.kind === 'retired hurt') retiredHurt.add(w.player_out);
          else if (w.kind !== 'retired not out') wickets += 1;
        }
      }
    }
    // An over the umpires miscounted (5 or 7 balls) still counts as one over in the records.
    const miscounted = (inn as { miscounted_overs?: Record<string, { balls: number }> })
      .miscounted_overs;
    for (const o of Object.values(miscounted ?? {})) legalBalls -= o.balls - bpo;
    // A batter absent hurt, or retired hurt and never back, can't bat: the side is all out
    // one wicket sooner (scorecards show it as all out).
    wickets += (inn.absent_hurt?.length ?? 0) + retiredHurt.size;
    return { team: inn.team, runs, legalBalls, wickets, boundaries, target: inn.target };
  });

  const boundaries: Record<string, number> = { [home]: 0, [away]: 0 };
  for (const inn of innings) boundaries[inn.team] = inn.boundaries;

  const nrr: SeasonMatch['nrr'] = {};
  const [first, second] = innings;
  if (!('noResult' in result) && first && second) {
    const chaseBalls = second.target?.overs ? ballsOf(second.target.overs, bpo) : fullBalls;
    const reduced = chaseBalls < fullBalls;
    const firstFigures: SeasonInnings = reduced
      ? {
          runs: second.target!.runs! - 1,
          legalBalls: chaseBalls,
          allOut: false,
          quotaBalls: chaseBalls,
        }
      : {
          runs: first.runs,
          legalBalls: first.legalBalls,
          allOut: first.wickets >= 10,
          quotaBalls: fullBalls,
        };
    const secondFigures: SeasonInnings = {
      runs: second.runs,
      legalBalls: second.legalBalls,
      allOut: second.wickets >= 10,
      quotaBalls: chaseBalls,
    };
    nrr[first.team] = { batting: firstFigures, bowling: secondFigures };
    nrr[second.team] = { batting: secondFigures, bowling: firstFigures };
  }

  return { source, date: info.dates[0]!, home, away, result, nrr, boundaries };
}
