import type { AwardReason, DismissalKind, PlayingConditions, TeamSide } from '@cricoraa/schema';

export type BatterStatus = 'notOut' | 'out' | 'retiredHurt' | 'retiredNotOut' | 'retiredOut';

export interface BatterStats {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  status: BatterStatus;
  dismissal?: { kind: DismissalKind; bowlerId?: string; fielderId?: string };
}

export interface BowlerStats {
  playerId: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface Extras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
}

export type InningsCloseReason =
  'allOut' | 'oversComplete' | 'targetReached' | 'declared' | 'conceded' | 'abandoned';

export interface InningsState {
  battingSide: TeamSide;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: Extras;
  strikerId: string | null;
  nonStrikerId: string | null;
  /** `null` between overs: a `bowlerChange` event must come before the next ball. */
  bowlerId: string | null;
  previousOverBowlerId: string | null;
  /**
   * Who bowled a delivery in this over and in the last finished one: more than one when a bowler
   * was replaced during the over. None of the last over's may bowl the next (Law 17.6).
   * Optional: snapshots saved before this field replay without it.
   */
  thisOverBowlerIds?: string[];
  previousOverBowlerIds?: string[];
  /** How many overs each bowler has bowled in, part overs included, for the over limit. */
  oversBowledIn?: Record<string, number>;
  battingOrder: string[];
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  /** The next delivery is a free hit. */
  freeHit: boolean;
  /** Runs needed to win (second innings only). */
  target: number | null;
  /** The target was set by the umpires after a revision, not by the first-innings score. */
  targetRevised: boolean;
  /** Legal balls allowed this innings (revised for rain); `null` = unlimited. */
  ballsLimit: number | null;
  /** Super-over round this innings belongs to (1, 2, …); `null` for the main innings. */
  superOver: number | null;
  closed: InningsCloseReason | null;
}

export type ResultMargin =
  | { type: 'runs'; runs: number }
  | { type: 'wickets'; wickets: number; ballsRemaining: number | null }
  | { type: 'conceded' }
  /** Decided by a super over; `round` is which one (a tied super over can be repeated). */
  | { type: 'superOver'; round: number }
  /** Super over tied; decided by most boundaries (fours and sixes) in the whole match. */
  | { type: 'boundaryCount' }
  /** A tie the scorer settled with a coin toss (`tieDecision`). */
  | { type: 'coinToss' }
  /** Decided off the field: walkover, forfeit or awarded (`matchAwarded`). */
  | { type: 'awarded'; reason: AwardReason };

/** `revisedTarget`: decided against a target the umpires revised (rain), not the plain scores. */
export type MatchResult =
  | { kind: 'win'; winner: TeamSide; margin: ResultMargin; revisedTarget?: true }
  | { kind: 'tie'; revisedTarget?: true }
  | { kind: 'noResult' };

export type MatchDecision =
  { type: 'abandoned' } | { type: 'awarded'; winner: TeamSide; reason: AwardReason };

/** The scorer's answer to each tie in turn: the match, then any tied super over. */
export type TieChoice =
  { decision: 'superOver' } | { decision: 'tie' } | { decision: 'coinToss'; winner: TeamSide };

export interface MatchState {
  conditions: PlayingConditions;
  innings: InningsState[];
  /** Penalty runs awarded to a side that hasn't batted yet, added when its innings starts. */
  pendingPenalties: Record<TeamSide, number>;
  /** Overs per innings after a rain revision; applies to every innings started afterwards. */
  revisedOvers: number | null;
  /** Revised target announced between innings, applied when the chase starts. */
  pendingTarget: number | null;
  /**
   * The match was ended by a decision rather than by play: abandoned with no innings in progress,
   * or awarded to a side. Optional so snapshots stored before it existed still read.
   */
  decision?: MatchDecision | null;
  /** With `tieDecidedBy: 'scorer'`. Optional so older snapshots still read. */
  tieChoices?: TieChoice[];
  /** Named by the scorer after the result (ADR 0032). Optional so older snapshots still read. */
  playerOfMatch?: string;
  result: MatchResult | null;
}

export interface EngineError {
  code: string;
  message: string;
  /** Index in the effective event list, set by `replay`. */
  eventIndex?: number;
}

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: EngineError };

export const ok = <T>(value: T): EngineResult<T> => ({ ok: true, value });
export const fail = <T = never>(code: string, message: string): EngineResult<T> => ({
  ok: false,
  error: { code, message },
});
