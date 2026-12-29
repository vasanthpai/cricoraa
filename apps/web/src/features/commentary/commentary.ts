import {
  applyEvent,
  formatOvers,
  resolveEvents,
  type InningsState,
  type MatchState,
} from '@cricoraa/engine';
import type { BallEvent, MatchEvent, PlayingConditions } from '@cricoraa/schema';
import {
  dismissalText,
  replayStart,
  resultText,
  type Names,
  type Roster,
} from '../scoring/session';

/** Something worth celebrating, shown highlighted and (on the live page) with a banner. */
export type Milestone = {
  kind: 'teamRuns' | 'fifty' | 'hundred' | 'partnership' | 'fiveFor' | 'hatTrick' | 'result';
  text: string;
};

export type CommentaryLine = {
  /** Stable while the events don't change: event position and line number. */
  id: string;
  innings: number;
  /** "3.4" for a delivery; null for other lines. */
  over: string | null;
  kind:
    | 'dot'
    | 'runs'
    | 'four'
    | 'six'
    | 'extra'
    | 'wicket'
    | 'info'
    | 'overEnd'
    | 'inningsEnd'
    | 'result';
  text: string;
  /** The score after a delivery: "Lions 28/1". */
  score: string | null;
  /** A small aside, such as "Tarun is on a hat-trick". */
  note: string | null;
  milestones: Milestone[];
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const CLOSE_REASON: Partial<Record<NonNullable<InningsState['closed']>, string>> = {
  allOut: 'all out',
  oversComplete: 'overs complete',
  targetReached: 'target reached',
  declared: 'declared',
  conceded: 'conceded',
  abandoned: 'abandoned',
};

/**
 * Ball-by-ball commentary written from the events (after undos and corrections), with the
 * milestones each delivery reached. Pure: the same events always give the same lines, on the
 * scorer's phone and every viewer's.
 */
export function commentary(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
): CommentaryLine[] {
  const names: Names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const name = (id: string | null | undefined) => (id ? (names[id] ?? id) : 'someone');
  const bpo = conditions.ballsPerOver;
  const resolved = resolveEvents(events);
  if (!resolved.ok) return [];

  const lines: CommentaryLine[] = [];
  let state: MatchState = replayStart(conditions);
  // Per innings: runs when the over began and at the last wicket; each bowler's run of wickets.
  let overStartRuns = 0;
  let lastWicketRuns = 0;
  let streak: Record<string, number> = {};

  for (const [index, event] of resolved.value.entries()) {
    const applied = applyEvent(state, event);
    if (!applied.ok) break;
    const before = state;
    const after = applied.value;
    state = after;
    const inningsNo = after.innings.length - 1;
    const prev = before.innings[inningsNo];
    const inn = after.innings[inningsNo];
    if (!inn) {
      // Decided before a ball was bowled: a walkover, forfeit or abandonment.
      if (after.result) {
        const text = resultText(after.result, roster);
        lines.push({
          id: `${index}-0`,
          innings: 0,
          over: null,
          score: null,
          note: null,
          kind: 'result',
          text,
          milestones: [{ kind: 'result', text }],
        });
      }
      continue;
    }
    const team = roster[inn.battingSide].name;
    const score = `${team} ${inn.runs}/${inn.wickets}`;
    let n = 0;
    const add = (
      line: Omit<CommentaryLine, 'id' | 'innings' | 'note' | 'milestones' | 'over' | 'score'> &
        Partial<CommentaryLine>,
    ) =>
      lines.push({
        over: null,
        score: null,
        note: null,
        milestones: [],
        ...line,
        id: `${index}-${n++}`,
        innings: inningsNo,
      });

    if (event.type === 'inningsStart') {
      overStartRuns = 0;
      lastWicketRuns = 0;
      streak = {};
      const pair = inn.nonStrikerId
        ? `${name(inn.strikerId)} and ${name(inn.nonStrikerId)} open`
        : `${name(inn.strikerId)} opens`;
      const target = inn.target !== null ? ` ${team} need ${inn.target} to win.` : '';
      const label = inn.superOver !== null ? `${team} super over begins` : `${team} innings begins`;
      add({ kind: 'info', text: `${label}: ${pair}, ${name(inn.bowlerId)} to bowl.${target}` });
    } else if (event.type === 'ball' && prev) {
      const partnership = { before: prev.runs - lastWicketRuns, after: inn.runs - lastWicketRuns };
      add(ballLine(event, prev, inn, { name, bpo, score, team, streak, partnership }));
      if (inn.wickets > prev.wickets) lastWicketRuns = inn.runs;
      // The over is complete: sum it up.
      if (inn.legalBalls > prev.legalBalls && inn.legalBalls % bpo === 0 && inn.closed === null) {
        add({
          kind: 'overEnd',
          text: `End of over ${inn.legalBalls / bpo}: ${plural(inn.runs - overStartRuns, 'run')}. ${score}`,
        });
        overStartRuns = inn.runs;
      }
    } else if (event.type === 'bowlerChange') {
      add({ kind: 'info', text: `${name(event.playerId)} comes on to bowl.` });
    } else if (event.type === 'batterIn') {
      add({ kind: 'info', text: `${name(event.playerId)} comes in to bat.` });
    } else if (event.type === 'retire') {
      add({
        kind: 'info',
        text: `${name(event.playerId)} retires ${event.kind === 'hurt' ? 'hurt' : 'out'}.`,
      });
    } else if (event.type === 'penalty') {
      add({
        kind: 'extra',
        text: `${plural(event.runs, 'penalty run')} to ${roster[event.side].name}.`,
        score,
      });
    } else if (event.type === 'playerOfMatch') {
      add({ kind: 'info', text: `Player of the match: ${name(event.playerId)}.` });
    } else if (event.type === 'tieDecision' && event.decision !== 'tie') {
      add({
        kind: 'info',
        text:
          event.decision === 'superOver'
            ? 'Scores level: the teams play a super over.'
            : 'Scores level: a coin toss decides it.',
      });
    } else if (event.type === 'reviseInnings') {
      const target = event.target === undefined ? '' : ` The target is now ${event.target}.`;
      add({
        kind: 'info',
        text: `The umpires change the innings to ${plural(event.overs, 'over')}.${target}`,
      });
    }

    if (prev && prev.closed === null && inn.closed !== null) {
      const why = CLOSE_REASON[inn.closed];
      add({
        kind: 'inningsEnd',
        text: `${team} innings ends: ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls, bpo)} ov)${why ? `, ${why}` : ''}.`,
      });
    }
    if (!before.result && after.result) {
      const text = resultText(after.result, roster);
      add({ kind: 'result', text, milestones: [{ kind: 'result', text }] });
    }
  }
  return lines;
}

function ballLine(
  event: BallEvent,
  prev: InningsState,
  inn: InningsState,
  ctx: {
    name: (id: string | null | undefined) => string;
    bpo: number;
    score: string;
    team: string;
    streak: Record<string, number>;
    /** Runs the current pair had added before and after this delivery. */
    partnership: { before: number; after: number };
  },
): Omit<CommentaryLine, 'id' | 'innings'> {
  const { name, bpo } = ctx;
  const bowlerId = prev.bowlerId ?? event.bowlerId ?? null;
  const strikerId = prev.strikerId ?? event.strikerId ?? null;
  const over = `${Math.floor(prev.legalBalls / bpo)}.${(prev.legalBalls % bpo) + 1}`;
  const runs = inn.runs - prev.runs;
  const legal = inn.legalBalls > prev.legalBalls;

  let outcome: string;
  let kind: CommentaryLine['kind'];
  if (event.wicket) {
    outcome = `OUT! ${name(event.wicket.playerOutId)} ${dismissal(event, bowlerId, name)}`;
    if (runs > 0) outcome += `, ${plural(runs, 'run')}`;
    kind = 'wicket';
  } else if (event.extra === 'wide') {
    outcome = event.extraRuns > 0 ? `wide, ${plural(event.extraRuns, 'more run')}` : 'wide';
    kind = 'extra';
  } else if (event.extra === 'noBall') {
    const off =
      event.batRuns > 0
        ? event.boundary
          ? event.batRuns === 6
            ? 'SIX!'
            : 'FOUR!'
          : plural(event.batRuns, 'run')
        : event.extraRuns > 0
          ? plural(event.extraRuns, event.noBallRunsKind === 'legBye' ? 'leg bye' : 'bye')
          : null;
    outcome = off ? `no-ball, ${off}` : 'no-ball';
    kind = 'extra';
  } else if (event.extra === 'bye' || event.extra === 'legBye') {
    outcome = plural(event.extraRuns, event.extra === 'bye' ? 'bye' : 'leg bye');
    kind = 'extra';
  } else if (event.boundary && event.batRuns === 6) {
    outcome = 'SIX!';
    kind = 'six';
  } else if (event.boundary && event.batRuns === 4) {
    outcome = 'FOUR!';
    kind = 'four';
  } else if (event.batRuns === 0) {
    outcome = 'no run';
    kind = 'dot';
  } else {
    outcome = plural(event.batRuns, 'run');
    kind = 'runs';
  }
  const freeHit = prev.freeHit ? 'Free hit: ' : '';
  const text = `${freeHit}${name(bowlerId)} to ${name(strikerId)}, ${outcome}`;

  // Milestones reached on this delivery.
  const milestones: Milestone[] = [];
  if (Math.floor(inn.runs / 50) > Math.floor(prev.runs / 50)) {
    milestones.push({ kind: 'teamRuns', text: `${ctx.team} ${Math.floor(inn.runs / 50) * 50} up` });
  }
  if (strikerId) {
    const was = prev.batters[strikerId]?.runs ?? 0;
    const now = inn.batters[strikerId];
    if (now) {
      for (const [mark, label, k] of [
        [50, 'Fifty', 'fifty'],
        [100, 'Hundred', 'hundred'],
      ] as const) {
        if (was < mark && now.runs >= mark) {
          milestones.push({
            kind: k,
            text: `${label} for ${name(strikerId)}! ${now.runs} off ${plural(now.balls, 'ball')}`,
          });
        }
      }
    }
  }
  const { before, after } = ctx.partnership;
  if (Math.floor(after / 50) > Math.floor(before / 50) && prev.strikerId && prev.nonStrikerId) {
    milestones.push({
      kind: 'partnership',
      text: `${Math.floor(after / 50) * 50} partnership: ${name(prev.strikerId)} and ${name(prev.nonStrikerId)}`,
    });
  }

  let note: string | null = null;
  if (bowlerId) {
    const was = prev.bowlers[bowlerId]?.wickets ?? 0;
    const now = inn.bowlers[bowlerId]?.wickets ?? 0;
    const credited = now > was;
    if (credited) ctx.streak[bowlerId] = (ctx.streak[bowlerId] ?? 0) + 1;
    else if (legal) ctx.streak[bowlerId] = 0;
    const run = ctx.streak[bowlerId] ?? 0;
    if (credited && run === 3)
      milestones.push({ kind: 'hatTrick', text: `Hat-trick for ${name(bowlerId)}!` });
    if (credited && run === 2 && inn.closed === null) note = `${name(bowlerId)} is on a hat-trick`;
    if (credited && was < 5 && now >= 5) {
      milestones.push({ kind: 'fiveFor', text: `Five wickets for ${name(bowlerId)}!` });
    }
  }

  return { over, kind, text, score: ctx.score, note, milestones };
}

/** "c Tejas b Tarun", without the batter's name. */
function dismissal(
  event: BallEvent,
  bowlerId: string | null,
  name: (id: string | null | undefined) => string,
): string {
  const wicket = event.wicket!;
  const names: Names = {};
  for (const id of [bowlerId, wicket.fielderId, wicket.playerOutId]) if (id) names[id] = name(id);
  return dismissalText(wicket, bowlerId ?? undefined, names);
}

/** Lines shown at a time: a long match has hundreds, and a phone only needs the latest. */
export const COMMENTARY_PAGE = 30;

/** The newest `pages` pages of lines, newest first, and how many older lines are left. */
export function newestFirst(
  lines: CommentaryLine[],
  pages: number,
): { shown: CommentaryLine[]; older: number } {
  const count = Math.min(lines.length, pages * COMMENTARY_PAGE);
  return { shown: lines.slice(lines.length - count).reverse(), older: lines.length - count };
}
