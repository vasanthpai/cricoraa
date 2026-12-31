import { applyEvent, createMatch, resolveEvents, type MatchState } from '@cricoraa/engine';
import type { MatchEvent, PlayingConditions } from '@cricoraa/schema';

/** One ball as a dot on a player card: what kind of ball it was and what to print in it. */
export type BallMark = {
  kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';
  /** "4", "W", "wd"; empty for a dot ball. */
  label: string;
};

/** Every ball the player faced, and every ball they bowled, in order (super overs left out). */
export type PlayerBalls = { batting: BallMark[]; bowling: BallMark[] };

/**
 * A player's balls in one match, replayed from its events like the scorecard, so a card's dots
 * always agree with it. `playerIds` are one person's records. A ball faced is one the batter's
 * ball count went up for (not a wide). A bowled ball shows the wicket if the bowler was credited
 * with one, else a wide or no-ball, else the runs charged to the bowler.
 */
export function playerBalls(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  playerIds: readonly string[],
): PlayerBalls {
  const ids = new Set(playerIds);
  const out: PlayerBalls = { batting: [], bowling: [] };
  const resolved = resolveEvents(events);
  if (!resolved.ok) return out;
  let state: MatchState = createMatch(conditions);
  for (const event of resolved.value) {
    const index = state.innings.length - 1;
    const was = state.innings[index];
    const r = applyEvent(state, event);
    if (!r.ok) break;
    state = r.value;
    const now = state.innings[index];
    if (event.type !== 'ball' || !was || !now || was.superOver !== null) continue;

    const striker = was.strikerId;
    if (striker && ids.has(striker)) {
      const before = was.batters[striker];
      const after = now.batters[striker];
      if (before && after && after.balls > before.balls) {
        const runs = after.runs - before.runs;
        if (after.status === 'out' && before.status !== 'out') {
          out.batting.push({ kind: 'wicket', label: 'W' });
        } else if (after.sixes > before.sixes) out.batting.push({ kind: 'six', label: '6' });
        else if (after.fours > before.fours) out.batting.push({ kind: 'four', label: '4' });
        else if (runs === 0) out.batting.push({ kind: 'dot', label: '' });
        else out.batting.push({ kind: 'run', label: String(runs) });
      }
    }

    const bowler = was.bowlerId;
    if (bowler && ids.has(bowler)) {
      const before = was.bowlers[bowler];
      const after = now.bowlers[bowler];
      if (after) {
        const charged = after.runs - (before?.runs ?? 0);
        const hit = (key: 'fours' | 'sixes') =>
          !!striker && (now.batters[striker]?.[key] ?? 0) > (was.batters[striker]?.[key] ?? 0);
        if (after.wickets > (before?.wickets ?? 0)) {
          out.bowling.push({ kind: 'wicket', label: 'W' });
        } else if (after.wides > (before?.wides ?? 0)) {
          out.bowling.push({ kind: 'extra', label: 'wd' });
        } else if (after.noBalls > (before?.noBalls ?? 0)) {
          out.bowling.push({ kind: 'extra', label: 'nb' });
        } else if (hit('sixes')) out.bowling.push({ kind: 'six', label: '6' });
        else if (hit('fours')) out.bowling.push({ kind: 'four', label: '4' });
        else if (charged === 0) out.bowling.push({ kind: 'dot', label: '' });
        else out.bowling.push({ kind: 'run', label: String(charged) });
      }
    }
  }
  return out;
}
