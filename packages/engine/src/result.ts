import type { TeamSide } from '@cricoraa/schema';
import type { MatchResult, MatchState } from './types';

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/**
 * The match result, or `null` while the match is still in progress.
 * Super overs and rain-reduced targets are planned rule modules (docs/rules-engine.md).
 */
export function computeResult(state: MatchState): MatchResult | null {
  const c = state.conditions;
  const [first, second] = state.innings;
  if (!first) return null;

  for (const inn of state.innings) {
    if (inn.closed === 'abandoned') return { kind: 'noResult' };
    if (inn.closed === 'conceded') {
      return { kind: 'win', winner: other(inn.battingSide), margin: { type: 'conceded' } };
    }
  }

  if (!second || second.closed === null || first.closed === null) return null;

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
