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
 * - `batRuns`: runs credited to the batter (must be 0 for byes, leg byes and wides).
 * - `extra` + `extraRuns`: byes / leg byes run, or runs run/boundary off a wide.
 *   Penalty runs for wides and no-balls come from Playing Conditions, not from here.
 * - `boundary`: the runs were a boundary (no strike change from those runs).
 * - `noBallRunsKind`: on a no-ball, whether `extraRuns` were byes or leg byes (Laws 18, 21).
 *   Only the penalty is a no-ball extra. Missing means byes, so events stored before this
 *   field existed still replay.
 */
export const BallEventSchema = z.object({
  type: z.literal('ball'),
  batRuns: z.number().int().min(0).max(7).default(0),
  extra: ExtraKindSchema.optional(),
  extraRuns: z.number().int().min(0).max(7).default(0),
  noBallRunsKind: z.enum(['bye', 'legBye']).optional(),
  boundary: z.boolean().default(false),
  wicket: WicketSchema.optional(),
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

export const BowlerChangeEventSchema = z.object({
  type: z.literal('bowlerChange'),
  playerId: PlayerIdSchema,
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

/** Voids the previous effective event. Events are never deleted, only voided. */
export const UndoEventSchema = z.object({ type: z.literal('undo') });

export const MatchEventSchema = z.discriminatedUnion('type', [
  BallEventSchema,
  InningsStartEventSchema,
  BatterInEventSchema,
  BowlerChangeEventSchema,
  RetireEventSchema,
  PenaltyEventSchema,
  InningsEndEventSchema,
  ReviseInningsEventSchema,
  UndoEventSchema,
]);

export type MatchEvent = z.infer<typeof MatchEventSchema>;
export type MatchEventInput = z.input<typeof MatchEventSchema>;
export type BallEvent = z.infer<typeof BallEventSchema>;

export function parseMatchEvent(input: unknown): MatchEvent {
  return MatchEventSchema.parse(input);
}
