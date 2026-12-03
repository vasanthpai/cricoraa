import type { DismissalKind, PlayingConditions, TeamSide } from '@cricoraa/schema';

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
  battingOrder: string[];
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  /** The next delivery is a free hit. */
  freeHit: boolean;
  /** Runs needed to win (second innings only). */
  target: number | null;
  closed: InningsCloseReason | null;
}

export type ResultMargin =
  | { type: 'runs'; runs: number }
  | { type: 'wickets'; wickets: number; ballsRemaining: number | null }
  | { type: 'conceded' };

export type MatchResult =
  { kind: 'win'; winner: TeamSide; margin: ResultMargin } | { kind: 'tie' } | { kind: 'noResult' };

export interface MatchState {
  conditions: PlayingConditions;
  innings: InningsState[];
  /** Penalty runs awarded to a side that hasn't batted yet, added when its innings starts. */
  pendingPenalties: Record<TeamSide, number>;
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
