import { z } from 'zod';

/**
 * Playing Conditions: every rule a match is played under.
 *
 * Stored as JSON on the tournament (default) and snapshotted onto each match at the toss,
 * so later edits never change past results. The engine reads rules ONLY from this object.
 *
 * Bump `schemaVersion` and add a migration function whenever the shape changes
 * (see docs/rules-engine.md, "Versioning").
 */
export const PlayingConditionsSchema = z
  .object({
    schemaVersion: z.literal(1),
    name: z.string().min(1).max(80),

    /** Overs per innings. `null` = unlimited (time-based or declaration cricket). */
    oversPerInnings: z.number().int().min(1).max(50).nullable(),
    ballsPerOver: z.number().int().min(1).max(10).default(6),
    playersPerSide: z.number().int().min(2).max(11),
    /** Innings per side. Two-innings matches are planned (see docs/rules-engine.md). */
    inningsPerSide: z.literal(1).default(1),
    /** Max overs one bowler may bowl. `null` = no limit. */
    maxOversPerBowler: z.number().int().min(1).nullable(),

    extras: z.object({
      /** Penalty runs for a wide (0, 1 or 2). */
      wideRuns: z.number().int().min(0).max(2).default(1),
      /** Penalty runs for a no-ball (0, 1 or 2). */
      noBallRuns: z.number().int().min(0).max(2).default(1),
      /** If false, a wide counts as one of the over's balls (common in tennis-ball cricket). */
      wideRebowled: z.boolean().default(true),
      /** If false, a no-ball counts as one of the over's balls. */
      noBallRebowled: z.boolean().default(true),
      /** Next delivery after a no-ball is a free hit. */
      freeHitOnNoBall: z.boolean().default(true),
    }),

    /** The last remaining batter may continue alone. */
    lastManStanding: z.boolean().default(false),

    /**
     * Local rule: every incoming batter faces the next ball, whatever end the dismissed batter
     * was at. Off = Laws of Cricket (the new batter takes the end where the wicket fell).
     */
    newBatterFacesNextBall: z.boolean().default(false),

    retirement: z.object({
      /** Batter must retire (not out) on reaching this many runs. `null` = off. */
      retireAtRuns: z.number().int().min(1).nullable().default(null),
      /** Batter retired hurt may come back later. */
      retiredHurtCanReturn: z.boolean().default(true),
    }),

    /** Powerplay phases, 1-based over numbers, inclusive. Used for phase statistics. */
    powerplays: z
      .array(z.object({ fromOver: z.number().int().min(1), toOver: z.number().int().min(1) }))
      .default([]),

    /** A tied match goes to a super over (rules below). */
    superOverOnTie: z.boolean().default(false),

    /** Super-over rules, chosen by the organizer. Defaults follow ICC playing conditions. */
    superOver: z
      .object({
        /** A super-over innings ends after this many wickets. */
        wickets: z.number().int().min(1).max(10).default(2),
        overs: z.number().int().min(1).max(2).default(1),
        /**
         * If a super over is tied: `repeat` (another one, the other side batting first),
         * `tie` (the match is tied) or `boundaryCount` (most boundaries in the match wins).
         */
        ifTiedAgain: z.enum(['repeat', 'tie', 'boundaryCount']).default('repeat'),
        /** With `repeat`: the most super overs to play before calling it a tie. `null` = no cap. */
        maxSuperOvers: z.number().int().min(1).nullable().default(null),
        /** The bowler of a super over may bowl the next one for the same side. */
        sameBowlerAgain: z.boolean().default(false),
      })
      .prefault({}),
  })
  .superRefine((pc, ctx) => {
    if (pc.maxOversPerBowler !== null && pc.oversPerInnings !== null) {
      if (pc.maxOversPerBowler > pc.oversPerInnings) {
        ctx.addIssue({
          code: 'custom',
          path: ['maxOversPerBowler'],
          message: 'A bowler cannot be allowed more overs than the innings has.',
        });
      }
    }
    for (const [i, pp] of pc.powerplays.entries()) {
      if (pp.fromOver > pp.toOver) {
        ctx.addIssue({
          code: 'custom',
          path: ['powerplays', i],
          message: 'Powerplay must start before it ends.',
        });
      }
    }
  });

export type PlayingConditions = z.infer<typeof PlayingConditionsSchema>;
/** Input shape (defaults optional), e.g. for forms and presets. */
export type PlayingConditionsInput = z.input<typeof PlayingConditionsSchema>;

export function parsePlayingConditions(input: unknown): PlayingConditions {
  return PlayingConditionsSchema.parse(input);
}
