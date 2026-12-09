import type { MatchState } from '@cricoraa/engine';
import { useEffect, useRef } from 'react';
import { formatOf, resultOf, track } from '../../lib/telemetry';

/**
 * Counts overs and finished matches as the scorer records them. What was already scored when
 * the screen opened (a resumed match) isn't counted again.
 */
export function useScoringTelemetry(state: MatchState): void {
  const inningsNo = state.innings.length;
  const legalBalls = state.innings.at(-1)?.legalBalls ?? 0;
  const finished = !!state.result;
  const seen = useRef({ inningsNo, legalBalls, finished });

  useEffect(() => {
    const before = seen.current;
    seen.current = { inningsNo, legalBalls, finished };
    const format = formatOf(state.conditions);
    const bpo = state.conditions.ballsPerOver;
    const overDone =
      inningsNo === before.inningsNo && legalBalls > before.legalBalls && legalBalls % bpo === 0;
    if (overDone) track('ball_scored', { format, over: legalBalls / bpo });
    if (finished && !before.finished && state.result) {
      track('match_completed', { format, result: resultOf(state.result) });
    }
  }, [inningsNo, legalBalls, finished, state.conditions, state.result]);
}
