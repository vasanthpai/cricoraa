import type { PlayingConditions, TeamSide } from '@cricoraa/schema';
import type { InningsState, MatchResult, MatchState } from './types';

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/** The match result, or `null` while the match is still in progress (or waiting for a super over). */
export function computeResult(state: MatchState): MatchResult | null {
  const c = state.conditions;
  const decision = state.decision ?? null;
  if (decision?.type === 'abandoned') return { kind: 'noResult' };
  if (decision?.type === 'awarded') {
    return {
      kind: 'win',
      winner: decision.winner,
      margin: { type: 'awarded', reason: decision.reason },
    };
  }
  const [first, second] = state.innings.filter((i) => i.superOver === null);
  if (!first) return null;

  for (const inn of state.innings) {
    if (inn.closed === 'abandoned') return { kind: 'noResult' };
    if (inn.closed === 'conceded') {
      return { kind: 'win', winner: other(inn.battingSide), margin: { type: 'conceded' } };
    }
  }

  if (!second || second.closed === null || first.closed === null) return null;
  const main = mainResult(c, first, second);
  if (main.kind !== 'tie') return main;
  if (c.tieDecidedBy === 'scorer') return scorerTieResult(state, main);
  if (!c.superOverOnTie) return main;
  return superOverResult(state);
}

/** Each tie in turn takes the scorer's choice; a super over chosen and won decides it. */
function scorerTieResult(state: MatchState, main: MatchResult): MatchResult | null {
  const choices = state.tieChoices ?? [];
  for (let k = 0; ; k++) {
    const choice = choices[k];
    if (!choice) return null;
    if (choice.decision === 'tie') return k === 0 ? main : { kind: 'tie' };
    if (choice.decision === 'coinToss') {
      return { kind: 'win', winner: choice.winner, margin: { type: 'coinToss' } };
    }
    const round = k + 1;
    const [a, b] = state.innings.filter((i) => i.superOver === round);
    if (!a || !b || a.closed === null || b.closed === null) return null;
    if (a.runs !== b.runs) {
      const winner = a.runs > b.runs ? a.battingSide : b.battingSide;
      return { kind: 'win', winner, margin: { type: 'superOver', round } };
    }
  }
}

/** How many level finishes there have been: the match, then each tied super over chosen. */
function tiesSoFar(state: MatchState): number {
  const [first, second] = state.innings.filter((i) => i.superOver === null);
  if (!first || !second || first.closed === null || second.closed === null) return 0;
  if (mainResult(state.conditions, first, second).kind !== 'tie') return 0;
  const choices = state.tieChoices ?? [];
  let ties = 1;
  for (let round = 1; choices[round - 1]?.decision === 'superOver'; round++) {
    const [a, b] = state.innings.filter((i) => i.superOver === round);
    if (!a || !b || a.closed === null || b.closed === null || a.runs !== b.runs) break;
    ties++;
  }
  return ties;
}

/** The scorer must now say how a tie is settled (`tieDecision`) before play can go on. */
export function awaitingTieDecision(state: MatchState): boolean {
  if (state.conditions.tieDecidedBy !== 'scorer' || state.result !== null) return false;
  if (state.innings.at(-1)?.closed === null) return false;
  return tiesSoFar(state) > (state.tieChoices ?? []).length;
}

/** Super overs in order: the first untied one decides; a tied one follows `ifTiedAgain`. */
function superOverResult(state: MatchState): MatchResult | null {
  const rules = state.conditions.superOver;
  for (let round = 1; ; round++) {
    const [a, b] = state.innings.filter((i) => i.superOver === round);
    if (!a || !b || a.closed === null || b.closed === null) return null;
    if (a.runs !== b.runs) {
      const winner = a.runs > b.runs ? a.battingSide : b.battingSide;
      return { kind: 'win', winner, margin: { type: 'superOver', round } };
    }
    if (rules.ifTiedAgain === 'tie') return { kind: 'tie' };
    if (rules.ifTiedAgain === 'boundaryCount') return boundaryCountResult(state);
    if (rules.maxSuperOvers !== null && round >= rules.maxSuperOvers) return { kind: 'tie' };
  }
}

function boundaryCountResult(state: MatchState): MatchResult {
  const count: Record<TeamSide, number> = { home: 0, away: 0 };
  for (const inn of state.innings) {
    for (const b of Object.values(inn.batters)) count[inn.battingSide] += b.fours + b.sixes;
  }
  if (count.home === count.away) return { kind: 'tie' };
  const winner: TeamSide = count.home > count.away ? 'home' : 'away';
  return { kind: 'win', winner, margin: { type: 'boundaryCount' } };
}

function mainResult(c: PlayingConditions, first: InningsState, second: InningsState): MatchResult {
  // Against a revised (rain) target the chase is judged on the target, not the first total.
  const revised = second.targetRevised && second.target !== null;
  const par = revised ? second.target! - 1 : first.runs;
  const flag = revised ? { revisedTarget: true as const } : {};

  if (second.runs > par) {
    const wicketsAvailable = c.lastManStanding ? c.playersPerSide : c.playersPerSide - 1;
    const limit = second.ballsLimit;
    return {
      kind: 'win',
      winner: second.battingSide,
      margin: {
        type: 'wickets',
        wickets: wicketsAvailable - second.wickets,
        ballsRemaining: limit === null ? null : limit - second.legalBalls,
      },
      ...flag,
    };
  }
  if (par > second.runs) {
    return {
      kind: 'win',
      winner: first.battingSide,
      margin: { type: 'runs', runs: par - second.runs },
      ...flag,
    };
  }
  return { kind: 'tie', ...flag };
}
