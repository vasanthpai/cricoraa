import { z } from 'zod';

/**
 * Ways to separate teams level on points, in the organizer's order. Each needs engine code
 * (`standings`), so the catalogue lives here rather than in a database table (ADR 0016).
 *
 * - `wins`: more wins.
 * - `nrr`: higher net run rate.
 * - `headToHead`: a mini-table of the matches between the tied teams only.
 * - `boundaryCount`: more fours and sixes across the tournament.
 * - `drawOfLots`: the organizer draws and records the order; the app never draws. Last only.
 */
export const TieBreakerSchema = z.enum([
  'wins',
  'nrr',
  'headToHead',
  'boundaryCount',
  'drawOfLots',
]);
export type TieBreaker = z.infer<typeof TieBreakerSchema>;

const pointsValue = z.number().int().min(-5).max(10);
const weight = (value: number) => z.number().min(-50).max(100).default(value);

/**
 * Impact score: points a player earns in a match, used for the most valuable player and to
 * suggest the player of the match. A hundred earns `hundred` instead of `fifty`; five wickets
 * earn `fiveWickets` instead of `threeWickets`. `fastScoring` and `runsSaved` compare a
 * batter's runs and a bowler's runs conceded with the match's own run rate, so they mean the
 * same in a T5 and a T20.
 */
export const ImpactWeightsSchema = z
  .object({
    /** Per run scored. */
    run: weight(1),
    /** Extra per four and per six. */
    four: weight(1),
    six: weight(2),
    fifty: weight(8),
    hundred: weight(16),
    /** Per run scored above the match's run rate for the balls faced (below it costs). */
    fastScoring: weight(0.5),
    wicket: weight(25),
    /** Per legal ball the bowler concedes nothing off. */
    dotBall: weight(1),
    maiden: weight(12),
    threeWickets: weight(8),
    fiveWickets: weight(16),
    /** Per run conceded below the match's run rate for the balls bowled (above it costs). */
    runsSaved: weight(1),
    catch: weight(8),
    runOut: weight(8),
    stumping: weight(12),
    /**
     * Added to each player of the winning side in the player of the match suggestion only: the
     * most valuable player adds up the figures, not the wins.
     */
    win: weight(10),
  })
  .prefault({});
export type ImpactWeights = z.infer<typeof ImpactWeightsSchema>;

const minBalls = z.number().int().min(0).max(3000).nullable().default(null);

/**
 * Tournament Rules: how a tournament turns results into a table. Stored as JSON on the
 * tournament. Points always rank first; `tieBreakers` separate teams level on points.
 *
 * Bump `schemaVersion` and add a migration function whenever the shape changes.
 */
export const TournamentRulesSchema = z
  .object({
    schemaVersion: z.literal(1),
    name: z.string().min(1).max(80),

    points: z
      .object({
        win: pointsValue.default(2),
        /** Only when the tie stands (no super over, or the super over is tied too). */
        tie: pointsValue.default(1),
        /** Abandoned, whether or not a ball was bowled. */
        noResult: pointsValue.default(1),
        loss: pointsValue.default(0),
        /** Walkover, forfeit or awarded match, for the side awarded it. */
        awardedWin: pointsValue.default(2),
        /** …and for the side that didn't turn up or refused to play. Some leagues use −1. */
        awardedLoss: pointsValue.default(0),
      })
      .prefault({}),

    tieBreakers: z.array(TieBreakerSchema).max(5).default(['nrr', 'headToHead', 'drawOfLots']),

    /** A player may be in only one team's squad in this tournament. */
    oneTeamPerPlayer: z.boolean().default(true),

    /**
     * Fewest balls faced or bowled to appear in the strike-rate and economy tables and awards,
     * so one lucky over doesn't win them. `null`: worked out from the format.
     */
    stats: z.object({ minBallsFaced: minBalls, minBallsBowled: minBalls }).prefault({}),

    awards: z.object({ impact: ImpactWeightsSchema }).prefault({}),
  })
  .superRefine((rules, ctx) => {
    if (new Set(rules.tieBreakers).size !== rules.tieBreakers.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['tieBreakers'],
        message: 'Each tie-breaker can be used only once.',
      });
    }
    const lots = rules.tieBreakers.indexOf('drawOfLots');
    if (lots !== -1 && lots !== rules.tieBreakers.length - 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['tieBreakers'],
        message: 'The draw of lots can only be the last tie-breaker.',
      });
    }
    const p = rules.points;
    if (p.win <= p.loss || p.awardedWin <= p.awardedLoss) {
      ctx.addIssue({
        code: 'custom',
        path: ['points'],
        message: 'A win must be worth more points than a loss.',
      });
    }
  });

export type TournamentRules = z.infer<typeof TournamentRulesSchema>;
export type TournamentRulesInput = z.input<typeof TournamentRulesSchema>;

export function parseTournamentRules(input: unknown): TournamentRules {
  return TournamentRulesSchema.parse(input);
}

export const TOURNAMENT_RULES_PRESETS = {
  standard: { schemaVersion: 1, name: 'Standard (points, then NRR)' },
  icc: {
    schemaVersion: 1,
    name: 'ICC style (points, wins, then NRR)',
    tieBreakers: ['wins', 'nrr', 'headToHead', 'drawOfLots'],
  },
  noShowPenalty: {
    schemaVersion: 1,
    name: 'Local: −1 point for a no-show',
    points: { awardedLoss: -1 },
  },
} as const satisfies Record<string, TournamentRulesInput>;

export type TournamentRulesPresetKey = keyof typeof TOURNAMENT_RULES_PRESETS;

/** A fresh, fully defaulted copy of a preset (safe to edit). */
export function getTournamentRulesPreset(key: TournamentRulesPresetKey): TournamentRules {
  return parseTournamentRules(structuredClone(TOURNAMENT_RULES_PRESETS[key]));
}
