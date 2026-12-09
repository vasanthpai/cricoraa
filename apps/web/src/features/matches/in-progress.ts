import { replay } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { scoreboard } from '../scoring/session';
import type { MatchDetails } from './api';

export type InProgressMatch = { matchId: string; title: string; score: string };

/** A match scored on this phone that has no result yet, as the home screen lists it. */
export function inProgress(
  matchId: string,
  match: MatchDetails,
  events: readonly MatchEvent[],
): InProgressMatch | null {
  if (events.length === 0) return null;
  let conditions;
  try {
    conditions = parsePlayingConditions(match.playing_conditions);
  } catch {
    return null;
  }
  const state = replay(conditions, events);
  if (!state.ok || state.value.result) return null;
  const board = scoreboard(state.value);
  const team = { home: match.home.name, away: match.away.name };
  return {
    matchId,
    title: `${team.home} v ${team.away}`,
    score: board
      ? `${team[board.battingSide]} ${board.runs}/${board.wickets} (${board.overs} ov)`
      : 'Not started',
  };
}
