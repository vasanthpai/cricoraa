import type {
  BallEvent,
  DismissalKind,
  ScoringEvent,
  PlayingConditions,
  TeamSide,
} from '@cricoraa/schema';
import { bowlerOverLimitError } from './bowler-limits';
import { awaitingTieDecision, computeResult } from './result';
import {
  fail,
  ok,
  type BatterStats,
  type EngineResult,
  type InningsState,
  type MatchState,
  type TieChoice,
} from './types';

export function createMatch(conditions: PlayingConditions): MatchState {
  return {
    conditions,
    innings: [],
    pendingPenalties: { home: 0, away: 0 },
    revisedOvers: null,
    pendingTarget: null,
    decision: null,
    result: null,
  };
}

/** Dismissals that credit the bowler with the wicket. */
const BOWLER_CREDITED: ReadonlySet<DismissalKind> = new Set([
  'bowled',
  'caught',
  'lbw',
  'stumped',
  'hitWicket',
]);
/** Dismissals possible off a wide. */
const ALLOWED_ON_WIDE: ReadonlySet<DismissalKind> = new Set([
  'stumped',
  'runOut',
  'hitWicket',
  'obstructingTheField',
]);
/** Dismissals possible off a no-ball or a free hit. */
const ALLOWED_ON_NO_BALL_OR_FREE_HIT: ReadonlySet<DismissalKind> = new Set([
  'runOut',
  'obstructingTheField',
  'hitTheBallTwice',
]);
/** Dismissals that can remove the non-striker. */
const CAN_DISMISS_NON_STRIKER: ReadonlySet<DismissalKind> = new Set([
  'runOut',
  'obstructingTheField',
]);

export function maxBalls(c: PlayingConditions): number | null {
  return c.oversPerInnings === null ? null : c.oversPerInnings * c.ballsPerOver;
}

/**
 * Apply one event. Pure: returns a new state and never mutates the input.
 * `undo` and `correction` events are resolved by `replay`, never passed here.
 */
export function applyEvent(state: MatchState, event: ScoringEvent): EngineResult<MatchState> {
  if (event.type === 'playerOfMatch') {
    // The one event that comes after the result: the award is part of the finished match.
    if (state.result === null) {
      return fail('noResultYet', 'The player of the match is named once the match has a result.');
    }
    return ok({ ...structuredClone(state), playerOfMatch: event.playerId });
  }
  if (state.result !== null) {
    return fail('matchComplete', 'The match already has a result.');
  }

  const next = structuredClone(state);

  switch (event.type) {
    case 'inningsStart':
      return startInnings(next, event);
    case 'batterIn':
      return withOpenInnings(next, (inn) => batterIn(next, inn, event.playerId));
    case 'bowlerChange':
      return withOpenInnings(next, (inn) =>
        bowlerChange(next, inn, event.playerId, event.overStart),
      );
    case 'ball':
      return withOpenInnings(next, (inn) => ball(next, inn, event));
    case 'retire':
      return withOpenInnings(next, (inn) => retire(next, inn, event.playerId, event.kind));
    case 'penalty':
      return withOpenInnings(next, (inn) => penalty(next, inn, event.side, event.runs));
    case 'reviseInnings':
      return reviseInnings(next, event);
    case 'swapStrike':
      return withOpenInnings(next, (inn) => {
        if (inn.strikerId === null || inn.nonStrikerId === null) {
          return fail('noNonStriker', 'Strike can only be swapped with two batters in.');
        }
        swapStrike(inn);
        return ok(next);
      });
    case 'tieDecision': {
      if (!awaitingTieDecision(next)) {
        return fail('notTied', 'There is no tie to settle now.');
      }
      if (event.decision === 'coinToss' && !event.winner) {
        return fail('coinTossWinner', 'Say which side won the coin toss.');
      }
      const choice: TieChoice =
        event.decision === 'coinToss'
          ? { decision: 'coinToss', winner: event.winner! }
          : { decision: event.decision };
      next.tieChoices = [...(next.tieChoices ?? []), choice];
      next.result = computeResult(next);
      return ok(next);
    }
    case 'matchAwarded':
      next.decision = { type: 'awarded', winner: event.winner, reason: event.reason };
      next.result = computeResult(next);
      return ok(next);
    case 'inningsEnd':
      if (event.reason === 'abandoned' && !hasOpenInnings(next)) {
        // Before the first ball or between innings: rain, bad light, ground unfit.
        next.decision = { type: 'abandoned' };
        next.result = computeResult(next);
        return ok(next);
      }
      return withOpenInnings(next, (inn) => {
        if (event.reason === 'allOut') {
          const vacancy = inn.strikerId === null || inn.nonStrikerId === null;
          const yetToBat = next.conditions.playersPerSide - inn.battingOrder.length;
          if (!vacancy || yetToBat > 0) {
            return fail('battersRemaining', 'The side is not all out: a batter can still come in.');
          }
        }
        inn.closed = event.reason;
        return finish(next, inn);
      });
  }
}

/**
 * Law 41.17: penalty runs to the batting side join the current innings. Runs to the fielding
 * side join its most recent completed innings (raising the target if it batted first), or wait
 * for its next innings if it hasn't batted yet.
 */
function penalty(
  state: MatchState,
  inn: InningsState,
  side: TeamSide,
  runs: number,
): EngineResult<MatchState> {
  if (side === inn.battingSide) {
    inn.runs += runs;
    inn.extras.penalties += runs;
    return finish(state, inn);
  }
  const previous = state.innings.findLast(
    (i) => i !== inn && i.battingSide === side && i.superOver === inn.superOver,
  );
  if (!previous) {
    state.pendingPenalties[side] += runs;
    return ok(state);
  }
  previous.runs += runs;
  previous.extras.penalties += runs;
  // A revised target moves with the runs; otherwise it is simply the new total plus one.
  if (inn.targetRevised) inn.target! += runs;
  else if (inn.target !== null) inn.target = previous.runs + 1;
  return finish(state, inn);
}

function oversToBalls(c: PlayingConditions, overs: number | null): number | null {
  return overs === null ? null : overs * c.ballsPerOver;
}

function reviseInnings(
  state: MatchState,
  e: Extract<ScoringEvent, { type: 'reviseInnings' }>,
): EngineResult<MatchState> {
  const c = state.conditions;
  const mainOver =
    state.innings.length >= 2 * c.inningsPerSide && state.innings.at(-1)!.closed !== null;
  if (mainOver || state.innings.some((i) => i.superOver !== null)) {
    return fail('superOverInProgress', 'Rain revisions do not apply to a super over.');
  }
  if (c.oversPerInnings !== null && e.overs > c.oversPerInnings) {
    return fail('revisionTooLong', `The match allows at most ${c.oversPerInnings} overs.`);
  }
  const current = state.innings.at(-1);
  const open = current !== undefined && current.closed === null ? current : null;
  const balls = e.overs * c.ballsPerOver;
  if (open && balls < open.legalBalls) {
    return fail('revisionTooShort', 'More overs than that have already been bowled.');
  }
  // The chase is the last innings: open now, or the next one to start.
  const chaseIndex = 2 * c.inningsPerSide - 1;
  const inningsIndex = open ? state.innings.length - 1 : state.innings.length;
  if (e.target !== undefined && inningsIndex !== chaseIndex) {
    return fail('noChase', 'A revised target can only be set for the chasing innings.');
  }

  state.revisedOvers = e.overs;
  if (!open) {
    if (e.target !== undefined) state.pendingTarget = e.target;
    return ok(state);
  }
  open.ballsLimit = balls;
  if (e.target !== undefined) {
    open.target = e.target;
    open.targetRevised = true;
  }
  return finish(state, open);
}

/**
 * The super-over innings that may start now, if any. The side that batted second (in the match,
 * then in each tied super over) bats first in the next one. The caller has already checked that
 * the match is waiting (no result yet, previous innings closed).
 */
function nextSuperOver(
  state: MatchState,
): { round: number; battingSide: TeamSide; first: boolean } | null {
  const c = state.conditions;
  const last = state.innings.at(-1);
  const scorer = c.tieDecidedBy === 'scorer';
  if ((!c.superOverOnTie && !scorer) || !last) return null;
  const played = state.innings.filter((i) => i.superOver !== null).length;
  if (played % 2 === 1) {
    const battingSide = last.battingSide === 'home' ? 'away' : 'home';
    return { round: last.superOver!, battingSide, first: false };
  }
  const round = played / 2 + 1;
  // The scorer chose each super over; the organizer's repeat rules don't apply.
  if (scorer) {
    const chosen = state.tieChoices?.[round - 1]?.decision === 'superOver';
    return chosen ? { round, battingSide: last.battingSide, first: true } : null;
  }
  if (round > 1 && c.superOver.ifTiedAgain !== 'repeat') return null;
  if (c.superOver.maxSuperOvers !== null && round > c.superOver.maxSuperOvers) return null;
  return { round, battingSide: last.battingSide, first: true };
}

/** Bowlers who may not bowl in this super over: whoever bowled the previous one for this side. */
function barredFromSuperOver(state: MatchState, round: number, battingSide: TeamSide): Set<string> {
  if (state.conditions.superOver.sameBowlerAgain || round === 1) return new Set();
  const previous = state.innings.find(
    (i) => i.superOver === round - 1 && i.battingSide === battingSide,
  );
  return new Set(Object.keys(previous?.bowlers ?? {}));
}

function hasOpenInnings(state: MatchState): boolean {
  const inn = state.innings.at(-1);
  return inn !== undefined && inn.closed === null;
}

function withOpenInnings(
  state: MatchState,
  fn: (inn: InningsState) => EngineResult<MatchState>,
): EngineResult<MatchState> {
  const inn = state.innings.at(-1);
  if (!inn || inn.closed !== null) {
    return fail('noOpenInnings', 'Start an innings first.');
  }
  return fn(inn);
}

function newBatter(playerId: string): BatterStats {
  return { playerId, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'notOut' };
}

function ensureBowler(inn: InningsState, playerId: string): void {
  inn.bowlers[playerId] ??= { playerId, legalBalls: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 };
}

function startInnings(
  state: MatchState,
  e: Extract<ScoringEvent, { type: 'inningsStart' }>,
): EngineResult<MatchState> {
  const c = state.conditions;
  const prev = state.innings.at(-1);
  if (prev && prev.closed === null) {
    return fail('inningsInProgress', 'The current innings has not finished.');
  }
  const isSuperOver = state.innings.length >= 2 * c.inningsPerSide;
  if (isSuperOver && awaitingTieDecision(state)) {
    return fail('tieUndecided', 'The match is tied: choose a super over, a tie or a coin toss.');
  }
  const next = isSuperOver ? nextSuperOver(state) : null;
  if (isSuperOver && !next) {
    return fail('noMoreInnings', 'All innings have been played.');
  }
  if (next && e.battingSide !== next.battingSide) {
    return fail(
      'superOverBattingOrder',
      `In super over ${next.round} ${next.battingSide} bats ${next.first ? 'first' : 'second'}.`,
    );
  }
  if (!isSuperOver && prev && prev.battingSide === e.battingSide) {
    return fail('sameSideBatsAgain', 'The other side must bat in the second innings.');
  }
  if (next && barredFromSuperOver(state, next.round, e.battingSide).has(e.bowlerId)) {
    return fail('superOverBowler', 'This bowler bowled the previous super over.');
  }
  if (e.nonStrikerId === null && !c.lastManStanding) {
    return fail('nonStrikerRequired', 'A non-striker is required.');
  }
  if (e.strikerId === e.nonStrikerId) {
    return fail('sameBatter', 'Striker and non-striker must be different players.');
  }

  const inn: InningsState = {
    battingSide: e.battingSide,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0 },
    strikerId: e.strikerId,
    nonStrikerId: e.nonStrikerId,
    bowlerId: e.bowlerId,
    previousOverBowlerId: null,
    thisOverBowlerIds: [],
    previousOverBowlerIds: [],
    oversBowledIn: {},
    battingOrder: [],
    batters: {},
    bowlers: {},
    freeHit: false,
    target: next
      ? next.first
        ? null
        : prev!.runs + 1
      : (state.pendingTarget ?? (prev ? prev.runs + 1 : null)),
    targetRevised: !next && state.pendingTarget !== null,
    ballsLimit: next
      ? c.superOver.overs * c.ballsPerOver
      : oversToBalls(c, state.revisedOvers ?? c.oversPerInnings),
    superOver: next ? next.round : null,
    closed: null,
  };
  if (!next) state.pendingTarget = null;
  const held = state.pendingPenalties[e.battingSide];
  inn.runs += held;
  inn.extras.penalties += held;
  state.pendingPenalties[e.battingSide] = 0;
  for (const id of [e.strikerId, e.nonStrikerId]) {
    if (id !== null) {
      inn.batters[id] = newBatter(id);
      inn.battingOrder.push(id);
    }
  }
  ensureBowler(inn, e.bowlerId);
  state.innings.push(inn);
  // Held penalty runs can reach the target before a ball is bowled.
  return held > 0 ? finish(state, inn) : ok(state);
}

function batterIn(
  state: MatchState,
  inn: InningsState,
  playerId: string,
): EngineResult<MatchState> {
  if (playerId === inn.strikerId || playerId === inn.nonStrikerId) {
    return fail('alreadyBatting', 'That player is already batting.');
  }
  const existing = inn.batters[playerId];
  if (existing) {
    const canReturn =
      existing.status === 'retiredHurt' && state.conditions.retirement.retiredHurtCanReturn;
    if (!canReturn) {
      return fail('alreadyBatted', 'That player has already batted.');
    }
    existing.status = 'notOut';
  } else {
    if (inn.battingOrder.length >= state.conditions.playersPerSide) {
      return fail('noBattersLeft', 'Every player in the side has already batted.');
    }
    inn.batters[playerId] = newBatter(playerId);
    inn.battingOrder.push(playerId);
  }
  if (inn.strikerId === null) inn.strikerId = playerId;
  else if (inn.nonStrikerId === null) {
    // Local rule: the incoming batter faces, so the batter already in moves to the other end.
    if (state.conditions.newBatterFacesNextBall) {
      inn.nonStrikerId = inn.strikerId;
      inn.strikerId = playerId;
    } else inn.nonStrikerId = playerId;
  } else return fail('noVacancy', 'Both batting positions are filled.');
  return ok(state);
}

function bowlerChange(
  state: MatchState,
  inn: InningsState,
  playerId: string,
  overStart: boolean | undefined,
): EngineResult<MatchState> {
  const c = state.conditions;
  const atOverStart = inn.legalBalls % c.ballsPerOver === 0;
  if (overStart !== undefined && overStart !== atOverStart) {
    return fail(
      'overStartMismatch',
      overStart
        ? 'This bowler change was recorded at the start of an over, but the over is not finished.'
        : 'This bowler change was recorded mid-over, but a new over is starting.',
    );
  }
  // Law 17.6: not two overs in a row, nor parts of them. Mid-over, the replacement can't be
  // the last over's bowler either.
  const lastOver =
    inn.previousOverBowlerIds ?? (inn.previousOverBowlerId ? [inn.previousOverBowlerId] : []);
  if (lastOver.includes(playerId)) {
    return fail(
      'consecutiveOvers',
      atOverStart
        ? 'A bowler cannot bowl two overs in a row, or parts of them.'
        : 'This bowler bowled the last over, so cannot bowl any of this one.',
    );
  }
  if (
    inn.superOver !== null &&
    barredFromSuperOver(state, inn.superOver, inn.battingSide).has(playerId)
  ) {
    return fail('superOverBowler', 'This bowler bowled the previous super over.');
  }
  // Mid-over too: a bowler who has used up their overs can't finish someone else's.
  const overLimit = bowlerOverLimitError(c, inn, playerId);
  if (overLimit) return fail('bowlerOverLimit', overLimit);
  ensureBowler(inn, playerId);
  inn.bowlerId = playerId;
  return ok(state);
}

function validateBall(state: MatchState, inn: InningsState, e: BallEvent): string | null {
  const isWide = e.extra === 'wide';
  const isNoBall = e.extra === 'noBall';
  if (inn.strikerId === null) return 'A striker must come in before the next ball.';
  if (inn.bowlerId === null) return 'Choose the bowler for the new over.';
  if (
    inn.nonStrikerId === null &&
    !(state.conditions.lastManStanding && isLastBatter(state, inn))
  ) {
    return 'A non-striker must come in before the next ball.';
  }
  if ((isWide || e.extra === 'bye' || e.extra === 'legBye') && e.batRuns > 0) {
    return 'Runs off a wide, bye or leg bye are not credited to the batter; use extraRuns.';
  }
  if (e.extra === undefined && e.extraRuns > 0) {
    return 'extraRuns needs an extra type.';
  }
  if (isNoBall && e.batRuns > 0 && e.extraRuns > 0) {
    return 'Runs off a no-ball are either off the bat or byes / leg byes, not both.';
  }
  if (e.noBallRunsKind !== undefined && !(isNoBall && e.extraRuns > 0)) {
    return 'noBallRunsKind only applies to byes or leg byes run off a no-ball.';
  }
  if (e.boundary) {
    const batBoundary = e.extraRuns === 0 && (e.batRuns === 4 || e.batRuns === 6);
    const extraBoundary = e.batRuns === 0 && e.extraRuns === 4;
    if (!batBoundary && !extraBoundary) return 'A boundary must be 4 or 6 runs.';
  }
  if (e.wicket) {
    const w = e.wicket;
    if (w.kind === 'timedOut') return 'Record a timed-out batter without a delivery.';
    if (isWide && !ALLOWED_ON_WIDE.has(w.kind)) return `A batter cannot be ${w.kind} off a wide.`;
    if ((isNoBall || (inn.freeHit && !isWide)) && !ALLOWED_ON_NO_BALL_OR_FREE_HIT.has(w.kind)) {
      return `A batter cannot be ${w.kind} off a no-ball or free hit.`;
    }
    if (w.playerOutId !== inn.strikerId && w.playerOutId !== inn.nonStrikerId) {
      return 'The dismissed player is not batting.';
    }
    if (w.playerOutId !== inn.strikerId && !CAN_DISMISS_NON_STRIKER.has(w.kind)) {
      return `Only the striker can be ${w.kind}.`;
    }
    if (w.crossed !== undefined && !CAN_DISMISS_NON_STRIKER.has(w.kind)) {
      return 'Only a run out or obstructing the field can record whether the batters crossed.';
    }
    if (w.kind === 'caught' && (e.batRuns > 0 || e.extraRuns > 0)) {
      return 'No runs are scored when a batter is caught.';
    }
  }
  return null;
}

/**
 * The names recorded with a ball must match the engine. A mismatch means an earlier correction
 * changed who was facing or bowling, and the balls after it need repairing.
 */
function checkRecordedNames(inn: InningsState, e: BallEvent): EngineResult<null> {
  if (e.bowlerId !== undefined && e.bowlerId !== inn.bowlerId) {
    return fail(
      'bowlerMismatch',
      inn.bowlerId === null
        ? `Ball recorded as bowled by ${e.bowlerId}, but a new over is starting.`
        : `Ball recorded as bowled by ${e.bowlerId}, but ${inn.bowlerId} is bowling.`,
    );
  }
  if (e.strikerId !== undefined && e.strikerId !== inn.strikerId) {
    return fail(
      'strikerMismatch',
      `Ball recorded as faced by ${e.strikerId}, but ${inn.strikerId ?? 'nobody'} is on strike.`,
    );
  }
  if (e.nonStrikerId !== undefined && e.nonStrikerId !== inn.nonStrikerId) {
    return fail(
      'nonStrikerMismatch',
      `Ball recorded with ${e.nonStrikerId ?? 'nobody'} at the non-striker's end, but it is ${inn.nonStrikerId ?? 'nobody'}.`,
    );
  }
  return ok(null);
}

function ball(state: MatchState, inn: InningsState, e: BallEvent): EngineResult<MatchState> {
  const names = checkRecordedNames(inn, e);
  if (!names.ok) return names;
  const invalid = validateBall(state, inn, e);
  if (invalid) return fail('invalidBall', invalid);

  const c = state.conditions;
  const isWide = e.extra === 'wide';
  const isNoBall = e.extra === 'noBall';
  const legal = !(isWide && c.extras.wideRebowled) && !(isNoBall && c.extras.noBallRebowled);
  const penalty = isWide ? c.extras.wideRuns : isNoBall ? c.extras.noBallRuns : 0;
  const strikerId = inn.strikerId as string;
  const bowlerId = inn.bowlerId as string;

  // Team score and extras. Runs taken off a no-ball without the bat are byes or leg byes;
  // only the penalty is a no-ball extra (Laws 18, 21).
  inn.runs += e.batRuns + e.extraRuns + penalty;
  if (isWide) inn.extras.wides += penalty + e.extraRuns;
  else if (isNoBall) {
    inn.extras.noBalls += penalty;
    if (e.noBallRunsKind === 'legBye') inn.extras.legByes += e.extraRuns;
    else inn.extras.byes += e.extraRuns;
  } else if (e.extra === 'bye') inn.extras.byes += e.extraRuns;
  else if (e.extra === 'legBye') inn.extras.legByes += e.extraRuns;

  // Batter
  const striker = inn.batters[strikerId] as BatterStats;
  if (!isWide) striker.balls += 1;
  striker.runs += e.batRuns;
  if (e.boundary && e.batRuns === 4) striker.fours += 1;
  if (e.boundary && e.batRuns === 6) striker.sixes += 1;

  // Bowler: byes and leg byes are not charged; wides and no-ball penalties are.
  ensureBowler(inn, bowlerId);
  const bowler = inn.bowlers[bowlerId]!;
  inn.thisOverBowlerIds ??= [];
  if (!inn.thisOverBowlerIds.includes(bowlerId)) {
    inn.thisOverBowlerIds.push(bowlerId);
    inn.oversBowledIn ??= {};
    inn.oversBowledIn[bowlerId] = (inn.oversBowledIn[bowlerId] ?? 0) + 1;
  }
  bowler.runs += e.batRuns + (isWide || isNoBall ? penalty : 0) + (isWide ? e.extraRuns : 0);
  if (legal) bowler.legalBalls += 1;
  if (isWide) bowler.wides += 1;
  if (isNoBall) bowler.noBalls += 1;
  if (legal) inn.legalBalls += 1;

  // Free hit: set by a no-ball, survives wides, consumed by any other delivery.
  if (isNoBall && c.extras.freeHitOnNoBall) inn.freeHit = true;
  else if (!isWide) inn.freeHit = false;

  // Strike rotation from runs physically run
  const runsRun = e.boundary ? 0 : e.batRuns + e.extraRuns;
  if (runsRun % 2 === 1) swapStrike(inn);

  // Wicket
  if (e.wicket) {
    const out = inn.batters[e.wicket.playerOutId]!;
    out.status = 'out';
    out.dismissal = {
      kind: e.wicket.kind,
      ...(BOWLER_CREDITED.has(e.wicket.kind) ? { bowlerId } : {}),
      ...(e.wicket.fielderId ? { fielderId: e.wicket.fielderId } : {}),
    };
    inn.wickets += 1;
    if (BOWLER_CREDITED.has(e.wicket.kind)) bowler.wickets += 1;
    // Crossed on the unfinished run: the batters change ends before the dismissed one leaves.
    if (e.wicket.crossed) swapStrike(inn);
    vacate(inn, out.playerId);
  }

  // Compulsory retirement (e.g. retire at 30)
  const retireAt = c.retirement.retireAtRuns;
  if (retireAt !== null) {
    for (const id of [inn.strikerId, inn.nonStrikerId]) {
      const b = id ? inn.batters[id] : undefined;
      if (b && b.status === 'notOut' && b.runs >= retireAt) {
        b.status = 'retiredNotOut';
        vacate(inn, b.playerId);
      }
    }
  }

  // End of over
  if (legal && inn.legalBalls % c.ballsPerOver === 0) {
    swapStrike(inn);
    inn.previousOverBowlerId = bowlerId;
    inn.previousOverBowlerIds = inn.thisOverBowlerIds ?? [bowlerId];
    inn.thisOverBowlerIds = [];
    inn.bowlerId = null;
  }

  // Last man standing: the lone batter always faces.
  if (
    inn.strikerId === null &&
    inn.nonStrikerId !== null &&
    c.lastManStanding &&
    isLastBatter(state, inn)
  ) {
    swapStrike(inn);
  }

  return finish(state, inn);
}

function retire(
  state: MatchState,
  inn: InningsState,
  playerId: string,
  kind: 'hurt' | 'out',
): EngineResult<MatchState> {
  if (playerId !== inn.strikerId && playerId !== inn.nonStrikerId) {
    return fail('notBatting', 'Only a batter at the crease can retire.');
  }
  const b = inn.batters[playerId]!;
  b.status = kind === 'hurt' ? 'retiredHurt' : 'retiredOut';
  if (kind === 'out') inn.wickets += 1;
  vacate(inn, playerId);
  return finish(state, inn);
}

function swapStrike(inn: InningsState): void {
  [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
}

function vacate(inn: InningsState, playerId: string): void {
  if (inn.strikerId === playerId) inn.strikerId = null;
  if (inn.nonStrikerId === playerId) inn.nonStrikerId = null;
}

/** Players who can still bat: not out, at the crease or yet to come, or retired hurt and allowed back. */
function battersRemaining(state: MatchState, inn: InningsState): number {
  const c = state.conditions;
  let gone = 0;
  for (const b of Object.values(inn.batters)) {
    if (b.status === 'out' || b.status === 'retiredOut' || b.status === 'retiredNotOut') gone += 1;
    if (b.status === 'retiredHurt' && !c.retirement.retiredHurtCanReturn) gone += 1;
  }
  return c.playersPerSide - gone;
}

function isLastBatter(state: MatchState, inn: InningsState): boolean {
  return battersRemaining(state, inn) === 1;
}

/** Close the innings if it is over, then compute the result if the match is over. */
function finish(state: MatchState, inn: InningsState): EngineResult<MatchState> {
  const c = state.conditions;
  if (inn.closed === null) {
    const limit = inn.ballsLimit;
    const remaining = battersRemaining(state, inn);
    const superOverWickets = inn.superOver !== null && inn.wickets >= c.superOver.wickets;
    if (inn.target !== null && inn.runs >= inn.target) inn.closed = 'targetReached';
    else if (superOverWickets || remaining === 0 || (remaining === 1 && !c.lastManStanding)) {
      inn.closed = 'allOut';
    } else if (limit !== null && inn.legalBalls >= limit) inn.closed = 'oversComplete';
  }
  if (inn.closed !== null) {
    state.result = computeResult(state);
  }
  return ok(state);
}
