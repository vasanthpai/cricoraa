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

  if (second.runs > first.runs) {
    const wicketsAvailable = c.lastManStanding ? c.playersPerSide : c.playersPerSide - 1;
    const limit = c.oversPerInnings === null ? null : c.oversPerInnings * c.ballsPerOver;
    return {
      kind: 'win',
      winner: second.battingSide,
      margin: {
        type: 'wickets',
        wickets: wicketsAvailable - second.wickets,
        ballsRemaining: limit === null ? null : limit - second.legalBalls,
      },
    };
  }
  if (first.runs > second.runs) {
    return {
      kind: 'win',
      winner: first.battingSide,
      margin: { type: 'runs', runs: first.runs - second.runs },
    };
  }
  return { kind: 'tie' };
}
