import {
  applyEvent,
  formatOvers,
  runRate,
  resolveEvents,
  type BatterStats,
  type Extras,
  type InningsState,
  type MatchState,
} from '@cricoraa/engine';
import type { MatchEvent, PlayingConditions, TeamSide } from '@cricoraa/schema';
import { describeBall } from './describe-ball';
import { dismissalParts, type DismissalPart, type Names, type Roster } from './session';

/**
 * The full scorecard, worked out by replaying the saved events on the phone. Every total comes
 * from the engine's state; only maidens, fall of wickets and the over list are counted here,
 * because they depend on the order of the balls.
 */
export type BattingLine = {
  playerId: string;
  name: string;
  howOut: string;
  /** The same, with the fielder and bowler marked for colouring. */
  howOutParts: DismissalPart[];
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  /** Still in (or retired hurt and able to come back). */
  notOut: boolean;
};

export type BowlingLine = {
  playerId: string;
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
  wides: number;
  noBalls: number;
};

export type FallOfWicket = { wicket: number; runs: number; name: string; overs: string };

export type OverSummary = {
  /** 1-based, as scorers count. */
  number: number;
  bowler: string;
  balls: string[];
  /** Each ball's position in the effective event list, for editing it. */
  ballIndexes: number[];
  runs: number;
  /** Score when the over ended, or now if it is still being bowled. */
  score: string;
};

export type InningsCard = {
  battingSide: TeamSide;
  /** Null for the main innings; 1, 2… for super overs. */
  superOver: number | null;
  title: string;
  runs: number;
  wickets: number;
  overs: string;
  /** Runs per over so far. */
  runRate: string;
  closed: boolean;
  batting: BattingLine[];
  didNotBat: string[];
  extras: Extras;
  extrasTotal: number;
  fallOfWickets: FallOfWicket[];
  bowling: BowlingLine[];
  overList: OverSummary[];
};

type Tally = {
  maidens: Record<string, number>;
  fallOfWickets: FallOfWicket[];
  overs: Map<
    number,
    OverSummary & { legalBalls: number; bowlerRuns: number; bowlers: Set<string> }
  >;
};

export function scorecard(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
): InningsCard[] {
  const names: Names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const name = (id: string) => names[id] ?? id;
  const bpo = conditions.ballsPerOver;

  const resolved = resolveEvents(events);
  if (!resolved.ok) return [];
  let state: MatchState = {
    conditions,
    innings: [],
    pendingPenalties: { home: 0, away: 0 },
    revisedOvers: null,
    pendingTarget: null,
    result: null,
  };
  const tallies: Tally[] = [];

  for (const [eventIndex, event] of resolved.value.entries()) {
    const r = applyEvent(state, event);
    if (!r.ok) break;
    const index = r.value.innings.length - 1;
    const before = state.innings[index];
    const after = r.value.innings[index];
    state = r.value;
    if (!after) continue;
    const tally = (tallies[index] ??= { maidens: {}, fallOfWickets: [], overs: new Map() });
    if (!before) continue;

    if (event.type === 'ball') {
      const bowlerId = before.bowlerId ?? event.bowlerId ?? '?';
      const overIndex = Math.floor(before.legalBalls / bpo);
      let over = tally.overs.get(overIndex);
      if (!over) {
        over = {
          number: overIndex + 1,
          bowler: name(bowlerId),
          balls: [],
          ballIndexes: [],
          runs: 0,
          score: '',
          legalBalls: 0,
          bowlerRuns: 0,
          bowlers: new Set(),
        };
        tally.overs.set(overIndex, over);
      }
      over.bowlers.add(bowlerId);
      over.balls.push(describeBall(event));
      over.ballIndexes.push(eventIndex);
      over.runs += after.runs - before.runs;
      over.legalBalls += after.legalBalls - before.legalBalls;
      over.bowlerRuns +=
        (after.bowlers[bowlerId]?.runs ?? 0) - (before.bowlers[bowlerId]?.runs ?? 0);
      over.score = `${after.runs}/${after.wickets}`;
      // A maiden is a whole over by one bowler with no runs against them (byes don't count).
      if (over.legalBalls === bpo && over.bowlerRuns === 0 && over.bowlers.size === 1) {
        tally.maidens[bowlerId] = (tally.maidens[bowlerId] ?? 0) + 1;
      }
    }

    if (after.wickets > before.wickets) {
      const outId =
        event.type === 'ball'
          ? event.wicket?.playerOutId
          : event.type === 'retire'
            ? event.playerId
            : undefined;
      tally.fallOfWickets.push({
        wicket: after.wickets,
        runs: after.runs,
        name: outId ? name(outId) : '?',
        overs: formatOvers(after.legalBalls, bpo),
      });
    }
  }

  return state.innings.map((inn, index) => inningsCard(inn, tallies[index], roster, names, bpo));
}

function inningsCard(
  inn: InningsState,
  tally: Tally | undefined,
  roster: Roster,
  names: Names,
  bpo: number,
): InningsCard {
  const name = (id: string) => names[id] ?? id;
  const team = roster[inn.battingSide].name;
  const extrasTotal = Object.values(inn.extras).reduce((sum, n) => sum + n, 0);
  return {
    battingSide: inn.battingSide,
    superOver: inn.superOver,
    title:
      inn.superOver === null
        ? `${team} innings`
        : `${team} super over${inn.superOver > 1 ? ` ${inn.superOver}` : ''}`,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: formatOvers(inn.legalBalls, bpo),
    runRate: runRate(inn.runs, inn.legalBalls, bpo).toFixed(2),
    closed: inn.closed !== null,
    batting: inn.battingOrder.map((id) => battingLine(inn.batters[id]!, names)),
    didNotBat: roster[inn.battingSide].players
      .filter((p) => !inn.battingOrder.includes(p.id))
      .map((p) => p.name),
    extras: inn.extras,
    extrasTotal,
    fallOfWickets: tally?.fallOfWickets ?? [],
    bowling: Object.values(inn.bowlers).map((b) => ({
      playerId: b.playerId,
      name: name(b.playerId),
      // Scorecards write a bowler's whole overs as "4", not "4.0".
      overs: formatOvers(b.legalBalls, bpo).replace(/\.0$/, ''),
      maidens: tally?.maidens[b.playerId] ?? 0,
      runs: b.runs,
      wickets: b.wickets,
      economy: b.legalBalls === 0 ? '–' : ((b.runs / b.legalBalls) * bpo).toFixed(2),
      wides: b.wides,
      noBalls: b.noBalls,
    })),
    overList: [...(tally?.overs.values() ?? [])].map(
      ({ number, bowler, balls, ballIndexes, runs, score }) => ({
        number,
        bowler,
        balls,
        ballIndexes,
        runs,
        score,
      }),
    ),
  };
}

function battingLine(b: BatterStats, names: Names): BattingLine {
  return {
    playerId: b.playerId,
    name: names[b.playerId] ?? b.playerId,
    howOut: howOutParts(b, names)
      .map((part) => part.text)
      .join(''),
    howOutParts: howOutParts(b, names),
    runs: b.runs,
    balls: b.balls,
    fours: b.fours,
    sixes: b.sixes,
    strikeRate: b.balls === 0 ? '–' : ((b.runs / b.balls) * 100).toFixed(1),
    notOut: b.status === 'notOut' || b.status === 'retiredHurt' || b.status === 'retiredNotOut',
  };
}

function howOutParts(b: BatterStats, names: Names): DismissalPart[] {
  const plain = (text: string): DismissalPart[] => [{ text, role: null }];
  switch (b.status) {
    case 'notOut':
      return plain('not out');
    case 'retiredHurt':
      return plain('retired hurt');
    case 'retiredNotOut':
      return plain('retired not out');
    case 'retiredOut':
      return plain('retired out');
    case 'out':
      return b.dismissal
        ? dismissalParts(
            {
              kind: b.dismissal.kind,
              playerOutId: b.playerId,
              ...(b.dismissal.fielderId ? { fielderId: b.dismissal.fielderId } : {}),
            },
            b.dismissal.bowlerId,
            names,
          )
        : plain('out');
  }
}

/** "Extras 7 (wd 3, nb 2, b 1, lb 1)": penalties only when there were any. */
export function extrasText(card: InningsCard): string {
  const e = card.extras;
  const parts = [`wd ${e.wides}`, `nb ${e.noBalls}`, `b ${e.byes}`, `lb ${e.legByes}`];
  if (e.penalties) parts.push(`pen ${e.penalties}`);
  return `${card.extrasTotal} (${parts.join(', ')})`;
}
