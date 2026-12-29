import { applyEvent, createMatch, replay, resolveEvents, type MatchState } from '@cricoraa/engine';
import type { MatchEvent, PlayingConditions, TeamSide } from '@cricoraa/schema';
import { commentary, type CommentaryLine } from '../commentary/commentary';
import { scorecard } from '../scoring/scorecard';
import type { Roster } from '../scoring/session';
import type { GroupTable } from '../tournaments/table';

export type OverlayLayout = 'bar' | 'corner';
/** The score over the play, or the points table as a scene of its own. */
export type OverlayShow = 'score' | 'table';
export type OverlayOptions = { layout: OverlayLayout; delaySeconds: number; show: OverlayShow };

/** A stream runs 10–30 seconds behind; two minutes covers the slowest. */
export const MAX_DELAY_SECONDS = 120;

/** The link's settings, read leniently: OBS users type these by hand. */
export function overlayOptions(search: string): OverlayOptions {
  const params = new URLSearchParams(search);
  const layout = params.get('layout') === 'corner' ? 'corner' : 'bar';
  const delay = Math.round(Number(params.get('delay') ?? 0));
  const delaySeconds = Number.isFinite(delay) ? Math.min(Math.max(delay, 0), MAX_DELAY_SECONDS) : 0;
  const show = params.get('show') === 'table' ? 'table' : 'score';
  return { layout, delaySeconds, show };
}

export function overlayLink(origin: string, matchId: string, options: OverlayOptions): string {
  const params = new URLSearchParams();
  if (options.show === 'table') params.set('show', 'table');
  else if (options.layout !== 'bar') params.set('layout', options.layout);
  if (options.delaySeconds > 0) params.set('delay', String(options.delaySeconds));
  const query = params.toString();
  return `${origin}/overlay/${matchId}${query ? `?${query}` : ''}`;
}

/**
 * How many events to show: those that arrived at least the delay ago, so the overlay keeps pace
 * with the stream, not ahead of it. Events only ever grow (undo is an event), so arrival times
 * are in order.
 */
export function shownCount(arrivals: readonly number[], now: number, delayMs: number): number {
  let count = 0;
  while (count < arrivals.length && arrivals[count]! <= now - delayMs) count++;
  return count;
}

export type Moment =
  | { kind: 'banner'; key: string; title: string; detail: string | null }
  | {
      kind: 'wicket';
      key: string;
      name: string;
      howOut: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      strikeRate: string;
      fall: string | null;
    }
  | { kind: 'batter'; key: string; playerId: string; side: TeamSide; name: string }
  | {
      kind: 'bowler';
      key: string;
      playerId: string;
      side: TeamSide;
      name: string;
      /** Figures so far in this match ("2-0-14-1"), or null on a first spell. */
      today: string | null;
    };

/** On screen long enough to read, short enough not to cover the next ball. */
export function durationOf(moment: Moment): number {
  return moment.kind === 'banner' ? 5000 : 8000;
}

const lineIndex = (line: CommentaryLine) => Number(line.id.split('-')[0]);

/**
 * The moments brought by events past `fromResolved` (a position in the effective list, as the
 * commentary counts): a banner for a four, six or milestone, a card for a wicket, a new batter
 * or a new bowler. A ball taken back is simply not there, so it brings nothing.
 */
export function newMoments(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
  fromResolved: number,
): { moments: Moment[]; resolvedLength: number } {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return { moments: [], resolvedLength: fromResolved };
  const list = resolved.value;
  if (list.length <= fromResolved) return { moments: [], resolvedLength: list.length };

  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const sideOf = (id: string): TeamSide =>
    roster.home.players.some((p) => p.id === id) ? 'home' : 'away';
  const lines = commentary(conditions, list, roster).filter((l) => lineIndex(l) >= fromResolved);
  const moments: Moment[] = [];

  for (let index = fromResolved; index < list.length; index++) {
    const event = list[index]!;
    const own = lines.filter((l) => lineIndex(l) === index);
    const key = `${index}`;
    if (event.type === 'batterIn') {
      moments.push({
        kind: 'batter',
        key,
        playerId: event.playerId,
        side: sideOf(event.playerId),
        name: names[event.playerId] ?? 'New batter',
      });
    } else if (event.type === 'bowlerChange') {
      const cards = scorecard(conditions, list.slice(0, index + 1), roster);
      const figures = cards.at(-1)?.bowling.find((b) => b.playerId === event.playerId);
      moments.push({
        kind: 'bowler',
        key,
        playerId: event.playerId,
        side: sideOf(event.playerId),
        name: names[event.playerId] ?? 'New bowler',
        // Just put on: the card lists them with nothing bowled yet.
        today:
          figures && figures.overs !== '0'
            ? `${figures.overs}-${figures.maidens}-${figures.runs}-${figures.wickets}`
            : null,
      });
    } else if (event.type === 'ball') {
      const milestone = own
        .flatMap((l) => l.milestones)
        .find((m) => m.kind !== 'result' && m.kind !== 'teamRuns');
      if (event.wicket) {
        const card = scorecard(conditions, list.slice(0, index + 1), roster).at(-1);
        const out = card?.batting.find((b) => b.playerId === event.wicket!.playerOutId);
        const fall = card?.fallOfWickets.at(-1);
        if (out) {
          moments.push({
            kind: 'wicket',
            key,
            name: out.name,
            howOut: out.howOut,
            runs: out.runs,
            balls: out.balls,
            fours: out.fours,
            sixes: out.sixes,
            strikeRate: out.strikeRate,
            fall: fall ? `${fall.runs}/${fall.wicket} (${fall.overs})` : null,
          });
        }
      }
      if (milestone) {
        // "Fifty for Lalit! 54 off 9 balls": the shout, then the numbers under it.
        const cut = milestone.text.indexOf('! ');
        moments.push({
          kind: 'banner',
          key: `${key}-m`,
          title: cut === -1 ? milestone.text : milestone.text.slice(0, cut + 1),
          detail: cut === -1 ? null : milestone.text.slice(cut + 2),
        });
      } else if (!event.wicket && event.boundary && (event.batRuns === 4 || event.batRuns === 6)) {
        moments.push({
          kind: 'banner',
          key,
          title: event.batRuns === 6 ? 'Six' : 'Four',
          detail: strikerScore(conditions, list.slice(0, index), list.slice(0, index + 1), names),
        });
      }
    }
  }
  return { moments, resolvedLength: list.length };
}

/** "Lalit 10* (2)": the batter who hit the ball, as they stand after it. */
function strikerScore(
  conditions: PlayingConditions,
  before: readonly MatchEvent[],
  after: readonly MatchEvent[],
  names: Record<string, string>,
): string | null {
  const was = replay(conditions, before);
  const now = replay(conditions, after);
  if (!was.ok || !now.ok) return null;
  const id = was.value.innings.at(-1)?.strikerId;
  const batter = id ? now.value.innings.at(-1)?.batters[id] : undefined;
  if (!id || !batter) return null;
  return `${names[id] ?? 'Batter'} ${batter.runs}* (${batter.balls})`;
}

export type Screen = 'waiting' | 'live' | 'break' | 'result';

/** The score while play is on; a summary between innings and at the end. */
export function screenOf(state: MatchState | null): Screen {
  if (!state) return 'waiting';
  if (state.result) return 'result';
  const inn = state.innings.at(-1);
  if (!inn) return 'waiting';
  return inn.closed !== null ? 'break' : 'live';
}

export type Partnership = { runs: number; balls: number; names: [string, string] };

/**
 * The stand between the two batters in now: every run while they were together (extras too, as
 * scorebooks count them) and the legal balls. It starts again at a wicket, a retirement or a new
 * innings: whenever the pair changes.
 */
export function partnership(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
): Partnership | null {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return null;
  let state = createMatch(conditions);
  let stand = { pair: '', runs: 0, balls: 0 };
  for (const event of resolved.value) {
    const r = applyEvent(state, event);
    if (!r.ok) break;
    const sameInnings = r.value.innings.length === state.innings.length;
    const was = state.innings.at(-1);
    const now = r.value.innings.at(-1);
    state = r.value;
    if (!now) continue;
    // A wicket ball's runs still belong to the stand it ended.
    if (sameInnings && was && event.type === 'ball') {
      stand.runs += now.runs - was.runs;
      stand.balls += now.legalBalls - was.legalBalls;
    }
    const pair = [now.strikerId, now.nonStrikerId].sort().join('|');
    if (!sameInnings || pair !== stand.pair) stand = { pair, runs: 0, balls: 0 };
  }
  const inn = state.innings.at(-1);
  if (!inn?.strikerId || !inn.nonStrikerId || inn.closed !== null) return null;
  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const [first, second] = [inn.strikerId, inn.nonStrikerId].sort((a, b) =>
    (names[a] ?? a).localeCompare(names[b] ?? b),
  ) as [string, string];
  return {
    runs: stand.runs,
    balls: stand.balls,
    names: [names[first] ?? 'Batter', names[second] ?? 'Batter'],
  };
}

type XiEntry = {
  team_id: string;
  is_captain: boolean;
  is_keeper: boolean;
  players: { id: string; name: string };
};

/** One side's playing XI by name, the captain and keeper marked as on a team sheet. */
export function playingXi(players: readonly XiEntry[], teamId: string): string[] {
  return players
    .filter((p) => p.team_id === teamId)
    .sort((a, b) => a.players.name.localeCompare(b.players.name, undefined, { numeric: true }))
    .map((p) => {
      const marks = [p.is_captain && 'c', p.is_keeper && 'wk'].filter(Boolean);
      return marks.length > 0 ? `${p.players.name} (${marks.join(', ')})` : p.players.name;
    });
}

/**
 * The table a match's viewers care about: its own group's, or for a knockout the latest table
 * both teams played in. Null when there is none (a knockout-only tournament).
 */
export function tableFor(
  tables: readonly GroupTable[],
  fixture: { group_id: string | null; home_team_id: string; away_team_id: string },
): GroupTable | null {
  const own = tables.find((t) => t.groupId === fixture.group_id);
  if (own) return own;
  const has = (t: GroupTable, id: string) => t.rows.some((r) => r.teamId === id);
  return (
    tables.findLast((t) => has(t, fixture.home_team_id) && has(t, fixture.away_team_id)) ?? null
  );
}
