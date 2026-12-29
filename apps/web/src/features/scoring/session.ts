import {
  applyEvent,
  awaitingTieDecision,
  formatOvers,
  resolveEvents,
  runRate,
  type MatchResult,
  type MatchState,
} from '@cricoraa/engine';
import {
  parseScoringEvent,
  type BallEvent,
  type DismissalKind,
  type MatchEvent,
  type Wicket,
  type PlayingConditions,
  type ScoringEvent,
  type TeamSide,
} from '@cricoraa/schema';
import { describeBall } from './describe-ball';
import { resultText } from './result-text';

export { resultText };

/**
 * What the scoring screen shows and asks for, worked out from the replayed match state. The
 * engine decides every rule: choices are tried against it, and its message explains a refusal.
 */
export type Player = { id: string; name: string };
export type Roster = Record<
  TeamSide,
  { name: string; players: Player[]; keeperId?: string | null }
>;
export type Names = Record<string, string>;

export type Step =
  | { kind: 'openers'; battingSide: TeamSide }
  | { kind: 'batter' }
  | { kind: 'bowler' }
  | { kind: 'ball' }
  /** Scores level and the scorer settles it: a super over, a tie or a coin toss (ADR 0030). */
  | { kind: 'tie' }
  /** `result` is null only if no innings can start and the engine has no result. */
  | { kind: 'finished'; result: MatchResult | null };

function tryEvent(state: MatchState, event: ScoringEvent) {
  return applyEvent(state, event);
}

/** Sides the engine would let open the next innings (dummy players: only the side matters). */
function sidesThatCanBat(state: MatchState): TeamSide[] {
  return (['home', 'away'] as const).filter(
    (battingSide) =>
      tryEvent(state, {
        type: 'inningsStart',
        battingSide,
        strikerId: '?striker',
        nonStrikerId: '?nonStriker',
        bowlerId: '?bowler',
      }).ok,
  );
}

export function nextStep(state: MatchState, battingFirst: TeamSide): Step {
  if (state.result) return { kind: 'finished', result: state.result };
  if (awaitingTieDecision(state)) return { kind: 'tie' };
  const inn = state.innings.at(-1);
  if (!inn || inn.closed !== null) {
    const sides = sidesThatCanBat(state);
    if (sides.length === 0) return { kind: 'finished', result: null };
    const battingSide = sides.includes(battingFirst) && !inn ? battingFirst : sides[0]!;
    return { kind: 'openers', battingSide };
  }
  if (inn.strikerId === null) return { kind: 'batter' };
  if (inn.nonStrikerId === null) {
    // Last man standing bats on alone when nobody is left to come in.
    const someoneCanCome = tryEvent(state, { type: 'batterIn', playerId: '?next' }).ok;
    if (someoneCanCome) return { kind: 'batter' };
  }
  if (inn.bowlerId === null) return { kind: 'bowler' };
  return { kind: 'ball' };
}

/**
 * What the side about to bat has to do, in words. Asked of the engine, which knows that a super
 * over starts level: "need N to win" would be wrong there.
 */
export function inningsAim(
  state: MatchState,
  battingSide: TeamSide,
  roster: Roster,
): string | null {
  const previous = state.innings.at(-1);
  if (!previous) return null;
  const r = tryEvent(state, {
    type: 'inningsStart',
    battingSide,
    strikerId: '?striker',
    nonStrikerId: '?nonStriker',
    bowlerId: '?bowler',
  });
  const inn = r.ok ? r.value.innings.at(-1)! : null;
  if (!inn) return null;
  const { name } = roster[battingSide];
  if (inn.target !== null) {
    const reduced = state.revisedOvers !== null && inn.superOver === null;
    const overs = reduced ? ` in ${count(state.revisedOvers!, 'over')}` : '';
    return `${name} need ${inn.target} to win${overs}.`;
  }
  const again = (inn.superOver ?? 1) > 1 ? 'another super over' : 'a super over';
  return `Scores level: ${again}. ${name} bat first.`;
}

export function openersProblem(
  state: MatchState,
  battingSide: TeamSide,
  strikerId: string | null,
  nonStrikerId: string | null,
  bowlerId: string | null,
): string | null {
  if (!strikerId) return 'Choose the striker.';
  if (!nonStrikerId && !state.conditions.lastManStanding) return 'Choose the non-striker.';
  if (!bowlerId) return 'Choose the bowler.';
  const r = tryEvent(state, {
    type: 'inningsStart',
    battingSide,
    strikerId,
    nonStrikerId,
    bowlerId,
  });
  return r.ok ? null : r.error.message;
}

export type Choice = { player: Player; reason: string | null; figures?: string };

/** Available players first (in roster order), then the blocked ones with the engine's reason. */
const availableFirst = (choices: Choice[]) => [
  ...choices.filter((c) => c.reason === null),
  ...choices.filter((c) => c.reason !== null),
];

export function batterChoices(state: MatchState, players: Player[]): Choice[] {
  const choices: Choice[] = [];
  for (const player of players) {
    const r = tryEvent(state, { type: 'batterIn', playerId: player.id });
    if (!r.ok && r.error.code === 'alreadyBatting') continue;
    choices.push({ player, reason: r.ok ? null : r.error.message });
  }
  return availableFirst(choices);
}

function bowlingFigures(state: MatchState, playerId: string): string | undefined {
  const inn = state.innings.at(-1);
  const figures = inn?.bowlers[playerId];
  if (!figures) return undefined;
  const bpo = state.conditions.ballsPerOver;
  const overs =
    figures.legalBalls % bpo === 0
      ? String(figures.legalBalls / bpo)
      : formatOvers(figures.legalBalls, bpo);
  return `${overs} ov · ${figures.runs} runs · ${figures.wickets} wkt`;
}

export function bowlerChoices(state: MatchState, players: Player[]): Choice[] {
  return availableFirst(
    players.map((player) => {
      const r = tryEvent(state, bowlerChangeEvent(state, player.id));
      return {
        player,
        reason: r.ok ? null : r.error.message,
        figures: bowlingFigures(state, player.id),
      };
    }),
  );
}

/**
 * Every ball records who was batting and bowling, so a later correction can be checked. Parsed
 * by the schema so its defaults (no extras, no wicket) are filled in, as the engine expects.
 */
export function ballEvent(state: MatchState, batRuns: number, boundary: boolean): BallEvent {
  const inn = state.innings.at(-1)!;
  return parseScoringEvent({
    type: 'ball',
    batRuns,
    boundary,
    strikerId: inn.strikerId!,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId!,
  }) as BallEvent;
}

/** An extra as the scorer picks it: the kind, the runs, and for a no-ball where they came from. */
export type ExtraChoice =
  | { kind: 'wide'; runs: number }
  | {
      kind: 'noBall';
      runs: number;
      from: 'bat' | 'bye' | 'legBye';
      /** Six off the bat that came from overthrows, so it isn't a six. */
      overthrows?: boolean;
    }
  | { kind: 'bye' | 'legBye'; runs: number };

export type ExtraOption = { label: string; choice: ExtraChoice };

/** Runs the batters ran (up to 4) plus four overthrows. Never a boundary. */
const OVERTHROWS = [5, 6, 7, 8];

/** The buttons on an extras sheet, in order: the usual runs, then runs with overthrows. */
export function extraOptions(
  kind: 'wide' | 'noBall' | 'bye' | 'legBye',
  from: 'bat' | 'bye' | 'legBye' = 'bat',
): ExtraOption[] {
  if (kind === 'wide') {
    return [
      ...[0, 1, 2, 3, 4].map((runs) => ({
        label: runs === 0 ? 'Wide only' : runs === 4 ? '+4 (boundary)' : `+${runs} run`,
        choice: { kind, runs },
      })),
      ...OVERTHROWS.map((runs) => ({ label: `+${runs} (overthrows)`, choice: { kind, runs } })),
    ];
  }
  if (kind === 'noBall') {
    const usual = from === 'bat' ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4];
    return [
      ...usual.map((runs) => ({
        label:
          runs === 0
            ? 'No-ball only'
            : runs === 4 || runs === 6
              ? `+${runs} (boundary)`
              : `+${runs}`,
        choice: { kind, runs, from: runs === 0 ? 'bat' : from } as ExtraChoice,
      })),
      ...OVERTHROWS.map((runs) => ({
        label: `+${runs} (overthrows)`,
        choice: {
          kind,
          runs,
          from,
          ...(from === 'bat' && runs === 6 && { overthrows: true }),
        } as ExtraChoice,
      })),
    ];
  }
  return [
    ...[1, 2, 3, 4].map((runs) => ({
      label: runs === 4 ? '4 (boundary)' : String(runs),
      choice: { kind, runs },
    })),
    ...OVERTHROWS.map((runs) => ({ label: `${runs} (overthrows)`, choice: { kind, runs } })),
  ];
}

/**
 * A delivery with an extra. Four runs off byes, leg byes or a wide count as a boundary (the
 * usual case); a four that was run is recorded as runs, not here.
 */
export function extraBallEvent(state: MatchState, choice: ExtraChoice): BallEvent {
  const inn = state.innings.at(-1)!;
  const { runs } = choice;
  const fields =
    choice.kind === 'noBall' && choice.from === 'bat'
      ? {
          extra: 'noBall',
          batRuns: runs,
          boundary: (runs === 4 || runs === 6) && !choice.overthrows,
        }
      : choice.kind === 'noBall'
        ? { extra: 'noBall', extraRuns: runs, noBallRunsKind: choice.from, boundary: runs === 4 }
        : { extra: choice.kind, extraRuns: runs, boundary: runs === 4 };
  return parseScoringEvent({
    type: 'ball',
    ...fields,
    strikerId: inn.strikerId!,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId!,
  }) as BallEvent;
}

export function penaltyEvent(side: TeamSide, runs: number): ScoringEvent {
  return parseScoringEvent({ type: 'penalty', side, runs });
}

const count = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** "Wide · 3 runs", "No-ball · +4 to Lalit · Free hit next", "2 leg byes". */
export function extraFeedback(
  event: BallEvent,
  conditions: PlayingConditions,
  names: Names,
): string {
  switch (event.extra) {
    case 'wide':
      return `Wide · ${count(conditions.extras.wideRuns + event.extraRuns, 'run')}`;
    case 'noBall': {
      const parts = ['No-ball'];
      if (event.batRuns > 0)
        parts.push(`+${event.batRuns} to ${names[event.strikerId ?? ''] ?? 'the batter'}`);
      else if (event.extraRuns > 0) {
        parts.push(
          event.noBallRunsKind === 'legBye'
            ? count(event.extraRuns, 'leg bye')
            : count(event.extraRuns, 'bye'),
        );
      }
      if (conditions.extras.freeHitOnNoBall) parts.push('Free hit next');
      return parts.join(' · ');
    }
    case 'bye':
      return count(event.extraRuns, 'bye');
    case 'legBye':
      return count(event.extraRuns, 'leg bye');
    default:
      return ballFeedback(event, names);
  }
}

export function bowlerChangeEvent(state: MatchState, playerId: string): ScoringEvent {
  const inn = state.innings.at(-1)!;
  return {
    type: 'bowlerChange',
    playerId,
    overStart: inn.legalBalls % state.conditions.ballsPerOver === 0,
  };
}

export type Scoreboard = {
  battingSide: TeamSide;
  superOver: boolean;
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  freeHit: boolean;
  /** The innings is closed: show the result, not a chase or free hit. */
  finished: boolean;
  chase: { target: number; need: number; ballsLeft: number | null; requiredRate: string } | null;
};

export function scoreboard(state: MatchState): Scoreboard | null {
  const inn = state.innings.at(-1);
  if (!inn) return null;
  const bpo = state.conditions.ballsPerOver;
  const ballsLeft = inn.ballsLimit === null ? null : inn.ballsLimit - inn.legalBalls;
  const need = inn.target === null ? null : Math.max(0, inn.target - inn.runs);
  const finished = inn.closed !== null;
  return {
    battingSide: inn.battingSide,
    superOver: inn.superOver !== null,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: formatOvers(inn.legalBalls, bpo),
    runRate: runRate(inn.runs, inn.legalBalls, bpo).toFixed(2),
    freeHit: inn.freeHit && !finished,
    finished,
    chase:
      finished || inn.target === null || need === null
        ? null
        : {
            target: inn.target,
            need,
            ballsLeft,
            requiredRate:
              ballsLeft === null || ballsLeft === 0 ? '–' : ((need / ballsLeft) * bpo).toFixed(2),
          },
  };
}

export type LoggedBall = { innings: number; over: number; label: string; event: BallEvent };

/** Every effective ball (undone ones removed) with its innings and over. */
export function ballLog(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
): LoggedBall[] {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return [];
  let state = replayStart(conditions);
  const balls: LoggedBall[] = [];
  for (const event of resolved.value) {
    const inn = state.innings.at(-1);
    const r = applyEvent(state, event);
    if (!r.ok) break;
    if (event.type === 'ball' && inn) {
      balls.push({
        innings: state.innings.length - 1,
        over: Math.floor(inn.legalBalls / conditions.ballsPerOver),
        label: describeBall(event),
        event,
      });
    }
    state = r.value;
  }
  return balls;
}

export function replayStart(conditions: PlayingConditions): MatchState {
  return {
    conditions,
    innings: [],
    pendingPenalties: { home: 0, away: 0 },
    revisedOvers: null,
    pendingTarget: null,
    result: null,
  };
}

/** The over being bowled, or the one just finished until the next bowler is chosen. */
export function thisOver(state: MatchState, log: LoggedBall[]): LoggedBall[] {
  const index = state.innings.length - 1;
  const inn = state.innings[index];
  if (!inn) return [];
  const bpo = state.conditions.ballsPerOver;
  const finished = inn.bowlerId === null || inn.closed !== null;
  const over =
    finished && inn.legalBalls > 0 && inn.legalBalls % bpo === 0
      ? inn.legalBalls / bpo - 1
      : Math.floor(inn.legalBalls / bpo);
  return log.filter((b) => b.innings === index && b.over === over);
}

/** What Undo will remove, in a few words: "4 by Lalit", "Tejas to bowl". */
export function lastEventLabel(events: readonly MatchEvent[], names: Names): string | null {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return null;
  // Undo reverses the latest step; when that step is an edit, it brings the old balls back.
  const steps: MatchEvent['type'][] = [];
  for (const e of events) {
    if (e.type === 'undo') steps.pop();
    else if (e.type !== 'replacePlayer') steps.push(e.type);
  }
  if (steps.at(-1) === 'correction') return 'edit';
  const last = resolved.value.at(-1);
  if (!last) return null;
  const name = (id: string | null | undefined) => (id ? (names[id] ?? 'batter') : 'batter');
  switch (last.type) {
    case 'ball': {
      if (last.wicket) return `W ${name(last.wicket.playerOutId)}`;
      const label = describeBall(last);
      if (label === '•') return 'dot ball';
      // Only runs off the bat are the batter's: "nb2 by Lalit", but "2wd", "1lb".
      return last.batRuns > 0 ? `${label} by ${name(last.strikerId)}` : label;
    }
    case 'bowlerChange':
      return `${name(last.playerId)} to bowl`;
    case 'batterIn':
      return `${name(last.playerId)} in`;
    case 'inningsStart':
      return 'start of innings';
    case 'penalty':
      return `${last.runs} penalty runs`;
    case 'retire':
      return `${name(last.playerId)} retired ${last.kind}`;
    case 'swapStrike':
      return 'strike swap';
    case 'matchAwarded':
      return 'match awarded';
    case 'playerOfMatch':
      return 'player of the match';
    case 'tieDecision':
      return last.decision === 'superOver'
        ? 'super over chosen'
        : last.decision === 'tie'
          ? 'tie accepted'
          : 'coin toss';
    case 'reviseInnings':
      return 'overs change';
    case 'inningsEnd':
      return last.reason === 'abandoned' ? 'no result' : 'end of innings';
    default:
      return 'last entry';
  }
}

/** "+4 to Lalit" after a tap, so a wrong tap is noticed at once. */
export function ballFeedback(event: BallEvent, names: Names): string {
  const batter = (event.strikerId && names[event.strikerId]) || 'the batter';
  if (event.batRuns === 0) return 'Dot ball';
  return `+${event.batRuns} to ${batter}`;
}

/** Ways out the scorer can pick. Timed out needs its own event (planned for v0.2). */
export const DISMISSALS: { kind: DismissalKind; label: string }[] = [
  { kind: 'bowled', label: 'Bowled' },
  { kind: 'caught', label: 'Caught' },
  { kind: 'lbw', label: 'LBW' },
  { kind: 'runOut', label: 'Run out' },
  { kind: 'stumped', label: 'Stumped' },
  { kind: 'hitWicket', label: 'Hit wicket' },
  { kind: 'obstructingTheField', label: 'Obstructing' },
  { kind: 'hitTheBallTwice', label: 'Hit twice' },
];

/** Run outs and obstructing can remove either batter; the rest only the striker. */
export const EITHER_BATTER: ReadonlySet<DismissalKind> = new Set(['runOut', 'obstructingTheField']);
export const NEEDS_FIELDER: ReadonlySet<DismissalKind> = new Set(['caught', 'runOut', 'stumped']);

export type Delivery = 'legal' | 'wide' | 'noBall';

export type WicketChoice = {
  kind: DismissalKind;
  delivery: Delivery;
  playerOutId: string;
  fielderId?: string;
  /** Runs completed before a run out (off the bat, or as wides off a wide). */
  runs: number;
  /** Where those runs came from when the ball wasn't hit: byes or leg byes. Off the bat if unset. */
  runsFrom?: 'bat' | 'bye' | 'legBye';
  /** Run out or obstructing: the batters had crossed on the unfinished run. */
  crossed?: boolean;
};

export function wicketEvent(state: MatchState, choice: WicketChoice): BallEvent {
  const inn = state.innings.at(-1)!;
  const wicket: Wicket = { kind: choice.kind, playerOutId: choice.playerOutId };
  if (choice.fielderId) wicket.fielderId = choice.fielderId;
  if (EITHER_BATTER.has(choice.kind) && choice.crossed !== undefined) {
    wicket.crossed = choice.crossed;
  }
  const from = choice.runs > 0 ? (choice.runsFrom ?? 'bat') : 'bat';
  const runs =
    choice.delivery === 'wide'
      ? { extra: 'wide', extraRuns: choice.runs }
      : choice.delivery === 'noBall'
        ? from === 'bat'
          ? { extra: 'noBall', batRuns: choice.runs }
          : { extra: 'noBall', extraRuns: choice.runs, noBallRunsKind: from }
        : from === 'bat'
          ? { batRuns: choice.runs }
          : { extra: from, extraRuns: choice.runs };
  return parseScoringEvent({
    type: 'ball',
    ...runs,
    wicket,
    strikerId: inn.strikerId!,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId!,
  }) as BallEvent;
}

/** The engine's refusal, in words a scorer uses. */
function plainReason(message: string, state: MatchState, delivery: Delivery): string {
  if (/off a wide/.test(message)) return 'Not out off a wide';
  if (/no-ball or free hit/.test(message)) {
    return delivery === 'noBall' ? 'Not out off a no-ball' : 'Not out on a free hit';
  }
  return message;
}

/** Every way out, with the engine's reason when it can't happen on this delivery. */
export function dismissalOptions(
  state: MatchState,
  delivery: Delivery,
): { kind: DismissalKind; label: string; reason: string | null }[] {
  const inn = state.innings.at(-1)!;
  const batters = [inn.strikerId, inn.nonStrikerId].filter((id): id is string => id !== null);
  return DISMISSALS.map(({ kind, label }) => {
    const candidates = EITHER_BATTER.has(kind) ? batters : batters.slice(0, 1);
    let reason: string | null = 'No batter can be out this way.';
    for (const playerOutId of candidates) {
      const r = applyEvent(state, wicketEvent(state, { kind, delivery, playerOutId, runs: 0 }));
      if (r.ok) {
        reason = null;
        break;
      }
      reason = plainReason(r.error.message, state, delivery);
    }
    return { kind, label, reason };
  });
}

/** As a scorecard writes it: "c Tejas b Tarun", "st †Tanmay b Tarun", "run out (Tanmay)". */
/** A piece of a dismissal; the fielder and bowler are marked so the scorecard can colour them. */
export type DismissalPart = { text: string; role: 'fielder' | 'bowler' | null };

export function dismissalParts(
  wicket: Wicket,
  bowlerId: string | undefined,
  names: Names,
): DismissalPart[] {
  const bowler = bowlerId ? (names[bowlerId] ?? bowlerId) : '';
  const fielder = wicket.fielderId ? (names[wicket.fielderId] ?? wicket.fielderId) : null;
  const plain = (text: string): DismissalPart => ({ text, role: null });
  const by = (text: string): DismissalPart => ({ text, role: 'bowler' });
  const field = (text: string): DismissalPart => ({ text, role: 'fielder' });
  switch (wicket.kind) {
    case 'bowled':
      return [plain('b '), by(bowler)];
    case 'caught':
      if (!fielder) return [plain('caught b '), by(bowler)];
      return wicket.fielderId === bowlerId
        ? [plain('c & b '), by(bowler)]
        : [plain('c '), field(fielder), plain(' b '), by(bowler)];
    case 'lbw':
      return [plain('lbw b '), by(bowler)];
    case 'runOut':
      return fielder ? [plain('run out ('), field(fielder), plain(')')] : [plain('run out')];
    case 'stumped':
      return fielder
        ? [plain('st '), field(`†${fielder}`), plain(' b '), by(bowler)]
        : [plain('stumped b '), by(bowler)];
    case 'hitWicket':
      return [plain('hit wicket b '), by(bowler)];
    case 'obstructingTheField':
      return [plain('obstructing the field')];
    case 'hitTheBallTwice':
      return [plain('hit the ball twice')];
    case 'timedOut':
      return [plain('timed out')];
  }
}

export function dismissalText(wicket: Wicket, bowlerId: string | undefined, names: Names): string {
  return dismissalParts(wicket, bowlerId, names)
    .map((part) => part.text)
    .join('');
}

export function wicketFeedback(event: BallEvent, names: Names): string {
  if (!event.wicket) return ballFeedback(event, names);
  const out = names[event.wicket.playerOutId] ?? event.wicket.playerOutId;
  return `OUT! ${out} ${dismissalText(event.wicket, event.bowlerId, names)}`;
}

export function retireEvent(playerId: string, kind: 'hurt' | 'out'): ScoringEvent {
  return parseScoringEvent({ type: 'retire', playerId, kind });
}

export function swapStrikeEvent(): ScoringEvent {
  return parseScoringEvent({ type: 'swapStrike' });
}
