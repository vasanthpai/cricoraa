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
  by_support?: boolean;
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
  const incoming = change.after as { name: string; withBalls?: boolean };
  return `${incoming.name} replaced ${out.name} in the ${team.name} XI${
    incoming.withBalls ? ', with everything scored under that name' : ''
  }`;
}

/** When the help asked for ends, or null when support has no way in (only its people are told). */
export function helpOpenUntil(match: MatchDetails, now = Date.now()): string | null {
  // A copy saved on the phone by an older version doesn't know about help.
  const until = (match.support_requests as MatchDetails['support_requests'] | undefined)?.until;
  return until && Date.parse(until) > now ? until : null;
}

/** Everything put right after the match was set up, oldest first, for everyone to see. */
export function corrections(match: MatchDetails): { key: string; text: string; at: string }[] {
  // Copies saved on the phone by older versions have neither list.
  const changes = (match.match_changes as MatchDetails['match_changes'] | undefined) ?? [];
  const fixes = (match.support_fixes as MatchDetails['support_fixes'] | undefined) ?? [];
  return [
    ...changes.map((change) => ({
      key: `change-${change.id}`,
      text: `${matchChangeText(change, match)}${change.by_support ? ' (by Cricoraa support)' : ''}`,
      at: change.changed_at,
    })),
    ...fixes.map((fix) => ({
      key: `fix-${fix.id}`,
      text: `Corrected by Cricoraa support: ${fix.reason}`,
      at: fix.fixed_at ?? '',
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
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
        event.type === 'replacePlayer'
          ? [event.byId]
          : event.type === 'batterIn' || event.type === 'bowlerChange'
            ? [event.playerId]
            : event.type === 'inningsStart'
              ? [event.strikerId, event.nonStrikerId, event.bowlerId]
              : [];
      return ids.some((id) => id !== null && !known.has(id));
    });
}
