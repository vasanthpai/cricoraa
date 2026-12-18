import type { MatchState } from '@cricoraa/engine';
import type { MatchEvent } from '@cricoraa/schema';
import type { MatchDetails } from './api';
import { battingFirst, type Side, type Toss } from './setup';

/**
 * What can still be put right about a match's toss and XIs. The database decides
 * (`change_toss`, `swap_player`); these checks explain it before asking, and cover balls this
 * phone hasn't sent yet.
 */

/** Who batted first; null before the first innings (or after undoing back to the start). */
export const battedFirst = (state: MatchState | null): Side | null =>
  state?.innings[0]?.battingSide ?? null;

/** Why a toss can't be saved, or null when it can. */
export function tossProblem(
  toss: Partial<Toss>,
  state: MatchState | null,
  names: Record<Side, string>,
): string | null {
  if (!toss.winner || !toss.choice) return 'Enter the toss.';
  const first = battedFirst(state);
  if (first && battingFirst({ winner: toss.winner, choice: toss.choice }) !== first) {
    return `${names[first]} have already batted first. Undo back to the start in scoring, then change the toss.`;
  }
  return null;
}

/**
 * Whether the player has batted, bowled or been named in a wicket. Someone picked by mistake and
 * undone hasn't; but undoing a correction brings the replaced balls back, so in a corrected
 * match anyone the log has named counts.
 */
export function tookPart(
  playerId: string,
  state: MatchState | null,
  events: readonly MatchEvent[],
): boolean {
  if (state && JSON.stringify(state.innings).includes(playerId)) return true;
  return (
    events.some((event) => event.type === 'correction') && JSON.stringify(events).includes(playerId)
  );
}

export type MatchChange = {
  id: number;
  kind: string;
  before: unknown;
  after: unknown;
  changed_at: string;
};

/** "Toss: was Lions, chose to bat" or "Dev came in for Manoj (Lions)". */
export function matchChangeText(
  change: MatchChange,
  match: Pick<MatchDetails, 'home' | 'away'>,
): string {
  if (change.kind === 'toss') {
    const before = change.before as Toss;
    return `Toss corrected: it said ${match[before.winner].name} won and chose to ${before.choice}`;
  }
  const out = change.before as { name: string; teamId: string };
  const team = out.teamId === match.home.id ? match.home : match.away;
  return `${(change.after as { name: string }).name} replaced ${out.name} in the ${team.name} XI`;
}

/** Players named in the events who aren't in the match as this phone knows it. */
export function namesUnknownPlayer(
  events: readonly MatchEvent[],
  match: Pick<MatchDetails, 'match_players'>,
): boolean {
  const known = new Set(match.match_players.map((entry) => entry.players.id));
  return events
    .flatMap((event) => (event.type === 'correction' ? event.events : [event]))
    .some((event) => {
      const ids =
        event.type === 'batterIn' || event.type === 'bowlerChange'
          ? [event.playerId]
          : event.type === 'inningsStart'
            ? [event.strikerId, event.nonStrikerId, event.bowlerId]
            : [];
      return ids.some((id) => id !== null && !known.has(id));
    });
}
