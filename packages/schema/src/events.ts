import { z } from 'zod';

export const TeamSideSchema = z.enum(['home', 'away']);
export type TeamSide = z.infer<typeof TeamSideSchema>;

export const PlayerIdSchema = z.string().min(1);

export const ExtraKindSchema = z.enum(['wide', 'noBall', 'bye', 'legBye']);
export type ExtraKind = z.infer<typeof ExtraKindSchema>;

export const DismissalKindSchema = z.enum([
  'bowled',
  'caught',
  'lbw',
  'runOut',
  'stumped',
  'hitWicket',
  'obstructingTheField',
  'hitTheBallTwice',
  'timedOut',
]);
export type DismissalKind = z.infer<typeof DismissalKindSchema>;

export const WicketSchema = z.object({
  kind: DismissalKindSchema,
  playerOutId: PlayerIdSchema,
  fielderId: PlayerIdSchema.optional(),
  /**
   * Run out or obstructing only: the batters had crossed on the unfinished run, so the batter
   * out was nearer the other end (Law 38.2). The incoming batter takes the end where the wicket
   * was broken. Missing means not crossed.
   */
  crossed: z.boolean().optional(),
});
export type Wicket = z.infer<typeof WicketSchema>;

/**
 * One delivery.
 *
 * - `batRuns`: runs credited to the batter (must be 0 for byes, leg byes and wides). Up to 8 here
 *   and in `extraRuns`: four run plus four overthrows (Law 19.8).
 * - `extra` + `extraRuns`: byes / leg byes run, or runs run/boundary off a wide.
 *   Penalty runs for wides and no-balls come from Playing Conditions, not from here.
 * - `boundary`: the runs were a boundary (no strike change from those runs).
 * - `noBallRunsKind`: on a no-ball, whether `extraRuns` were byes or leg byes (Laws 18, 21).
 *   Only the penalty is a no-ball extra. Missing means byes, so events stored before this
 *   field existed still replay.
 */
export const BallEventSchema = z.object({
  type: z.literal('ball'),
  batRuns: z.number().int().min(0).max(8).default(0),
  extra: ExtraKindSchema.optional(),
  extraRuns: z.number().int().min(0).max(8).default(0),
  noBallRunsKind: z.enum(['bye', 'legBye']).optional(),
  boundary: z.boolean().default(false),
  wicket: WicketSchema.optional(),
  /**
   * Who the scorer saw facing, at the other end and bowling. Optional, but the app always sends
   * them: replay rejects a ball whose names disagree with the engine, so a correction to an
   * earlier ball can never silently move later balls to another player.
   */
  strikerId: PlayerIdSchema.optional(),
  nonStrikerId: PlayerIdSchema.nullable().optional(),
  bowlerId: PlayerIdSchema.optional(),
});

export const InningsStartEventSchema = z.object({
  type: z.literal('inningsStart'),
  battingSide: TeamSideSchema,
  strikerId: PlayerIdSchema,
  nonStrikerId: PlayerIdSchema.nullable(),
  bowlerId: PlayerIdSchema,
});

export const BatterInEventSchema = z.object({
  type: z.literal('batterIn'),
  playerId: PlayerIdSchema,
});

/**
 * `overStart`: the change starts a new over (`true`) or replaces a bowler mid-over (`false`).
 * Optional; when given, replay checks it, so a correction that moves an over boundary is caught.
 */
export const BowlerChangeEventSchema = z.object({
  type: z.literal('bowlerChange'),
  playerId: PlayerIdSchema,
  overStart: z.boolean().optional(),
});

export const RetireEventSchema = z.object({
  type: z.literal('retire'),
  playerId: PlayerIdSchema,
  kind: z.enum(['hurt', 'out']),
});

export const PenaltyEventSchema = z.object({
  type: z.literal('penalty'),
  side: TeamSideSchema,
  runs: z.number().int().min(1).max(10),
});

export const InningsEndEventSchema = z.object({
  type: z.literal('inningsEnd'),
  /**
   * `allOut`: no batter is left to come in, but a retired-hurt batter can't return (the engine
   * would otherwise wait for them). Only accepted when that is the case.
   * `abandoned` is also accepted with no innings in progress (before the first ball, or between
   * innings): the match ends with no result.
   */
  reason: z.enum(['declared', 'conceded', 'abandoned', 'allOut']),
});

/**
 * Rain or delay: the umpires revise the overs per innings and, for the chase, may set a revised
 * target (from DLS or a local method, worked out outside the engine). Applies to the current
 * innings and every innings after it; recorded before the match, during or between innings.
 */
export const ReviseInningsEventSchema = z.object({
  type: z.literal('reviseInnings'),
  overs: z.number().int().min(1).max(50),
  target: z.number().int().min(1).optional(),
});

/**
 * A result decided off the field: a walkover (the other side didn't turn up), a forfeit, or a
 * match awarded by the umpires or organizer (Law 16.3, e.g. a side refuses to play on). Accepted
 * before the first ball or during play; it ends the match.
 */
export const MatchAwardedEventSchema = z.object({
  type: z.literal('matchAwarded'),
  winner: TeamSideSchema,
  reason: z.enum(['walkover', 'forfeit', 'awarded']),
});
export type AwardReason = z.infer<typeof MatchAwardedEventSchema>['reason'];

/**
 * The scorer settles a level finish (with `tieDecidedBy: 'scorer'`): play a super over, leave
 * the match tied, or name the side that won a coin toss. A tied super over asks again.
 */
export const TieDecisionEventSchema = z.object({
  type: z.literal('tieDecision'),
  decision: z.enum(['superOver', 'tie', 'coinToss']),
  /** With `coinToss`: the side that won it. */
  winner: TeamSideSchema.optional(),
});

/**
 * The player of the match (ADR 0032), named by the scorer once the match has a result. A later
 * one replaces it; undo takes it back.
 */
export const PlayerOfMatchEventSchema = z.object({
  type: z.literal('playerOfMatch'),
  playerId: z.string().min(1),
});

/**
 * The umpire says the other batter is facing (a scorer can't see every crossing): swap the
 * ends without a delivery. Later balls record their striker, so replay checks the swap.
 */
export const SwapStrikeEventSchema = z.object({ type: z.literal('swapStrike') });

/** Voids the previous effective event. Events are never deleted, only voided. */
export const UndoEventSchema = z.object({ type: z.literal('undo') });

/** Events that score the match (everything except `undo`, `correction` and `replacePlayer`). */
export const ScoringEventSchema = z.discriminatedUnion('type', [
  BallEventSchema,
  InningsStartEventSchema,
  BatterInEventSchema,
  BowlerChangeEventSchema,
  RetireEventSchema,
  PenaltyEventSchema,
  InningsEndEventSchema,
  ReviseInningsEventSchema,
  SwapStrikeEventSchema,
  MatchAwardedEventSchema,
  TieDecisionEventSchema,
  PlayerOfMatchEventSchema,
]);
export type ScoringEvent = z.infer<typeof ScoringEventSchema>;
export type ScoringEventInput = z.input<typeof ScoringEventSchema>;

/**
 * Corrects an earlier event: the effective events from position `from` (0-based, in the event
 * list as it stands after earlier undos and corrections) are replaced by `events` — the corrected
 * event followed by the repaired rest of the match. The replaced events stay in the log; an
 * `undo` straight after restores them.
 */
export const CorrectionEventSchema = z.object({
  type: z.literal('correction'),
  from: z.number().int().min(0),
  events: z.array(ScoringEventSchema).max(5000),
});

/**
 * The wrong name was picked, and that player has batted, bowled or fielded: everything scored so
 * far under `playerId` belongs to `byId`, who wasn't in the match yet (ADR 0022). Not a step:
 * `undo` after it reverses the step before. Written by the server together with the playing XI.
 */
export const ReplacePlayerEventSchema = z.object({
  type: z.literal('replacePlayer'),
  playerId: PlayerIdSchema,
  byId: PlayerIdSchema,
});

export const MatchEventSchema = z.discriminatedUnion('type', [
  ...ScoringEventSchema.options,
  UndoEventSchema,
  CorrectionEventSchema,
  ReplacePlayerEventSchema,
]);

export type MatchEvent = z.infer<typeof MatchEventSchema>;
export type MatchEventInput = z.input<typeof MatchEventSchema>;
export type BallEvent = z.infer<typeof BallEventSchema>;

export function parseMatchEvent(input: unknown): MatchEvent {
  return MatchEventSchema.parse(input);
}

export function parseScoringEvent(input: unknown): ScoringEvent {
  return ScoringEventSchema.parse(input);
}
