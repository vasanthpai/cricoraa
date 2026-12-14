import { z } from 'zod';
import { PlayingConditionsSchema } from './playing-conditions';

/**
 * Tournament structure: the ordered list of stages a tournament is played in (ADR 0017). A
 * stage is a league (one or more groups, each with its own table) or a knockout. The ready-made
 * structures below only fill in this list; the organizer can change every part of it.
 */

const stageName = z.string().trim().min(1, 'Give every stage a name.').max(60);

const stageBase = {
  name: stageName,
  /** This stage's own format. `null` = the tournament's Playing Conditions. */
  playingConditions: PlayingConditionsSchema.nullable().default(null),
};

/** Stored as JSON on the stage (`stages.settings`). Later options are added with defaults. */
export const LeagueSettingsSchema = z
  .object({
    /** How many teams go on to the next stage. Both 0 in the last stage: the table decides. */
    through: z
      .object({
        /** The top teams of every group. */
        perGroup: z.number().int().min(0).max(16).default(0),
        /** The best of the next-placed teams across the groups, e.g. 2 best third places. */
        bestNext: z.number().int().min(0).max(7).default(0),
      })
      .prefault({}),
    /**
     * Teams that met in the stage before bring that result with them, points and net run rate,
     * and don't meet again (a "Super Six"). Off: everyone starts from zero.
     */
    carryOver: z.boolean().default(false),
  })
  .prefault({});
export type LeagueSettings = z.infer<typeof LeagueSettingsSchema>;

export const KnockoutSettingsSchema = z
  .object({
    /**
     * - `bracket`: lose and you are out. Byes when the teams aren't 2, 4, 8 or 16.
     * - `playoffs`: four teams, the top two get a second chance (IPL style).
     */
    format: z.enum(['bracket', 'playoffs']).default('bracket'),
    /** The losing semi-finalists play for third place. Brackets only. */
    thirdPlace: z.boolean().default(false),
    /** A tied match: a super over, the team placed higher in the last stage, or you decide. */
    ifTied: z.enum(['superOver', 'higherPlaced', 'organizer']).default('superOver'),
    /** No result, with no reserve day: the team placed higher, or the organizer decides. */
    ifNoResult: z.enum(['higherPlaced', 'organizer']).default('higherPlaced'),
  })
  .prefault({});
export type KnockoutSettings = z.infer<typeof KnockoutSettingsSchema>;

export const LeagueStageSchema = z.object({
  kind: z.literal('league'),
  ...stageBase,
  /** 1: everyone in a group plays everyone once. 2: twice, home and away. */
  rounds: z.union([z.literal(1), z.literal(2)]).default(1),
  /** The groups by name. A league without groups has one. */
  groups: z.array(z.string().trim().min(1, 'Give every group a name.').max(40)).min(1).max(8),
  settings: LeagueSettingsSchema,
});
export const KnockoutStageSchema = z.object({
  kind: z.literal('knockout'),
  ...stageBase,
  settings: KnockoutSettingsSchema,
});
export const StageSchema = z.discriminatedUnion('kind', [LeagueStageSchema, KnockoutStageSchema]);
export type LeagueStage = z.infer<typeof LeagueStageSchema>;
export type Stage = z.infer<typeof StageSchema>;

/** How many teams go on from a league stage to the next one. */
export function teamsThrough(stage: Pick<LeagueStage, 'groups' | 'settings'>): number {
  const { perGroup, bestNext } = stage.settings.through;
  return stage.groups.length * perGroup + bestNext;
}

export const TournamentStructureSchema = z
  .array(StageSchema)
  .min(1)
  .max(5)
  .superRefine((stages, ctx) => {
    const issue = (index: number, message: string) =>
      ctx.addIssue({ code: 'custom', path: [index], message });

    for (const [i, stage] of stages.entries()) {
      const next = stages[i + 1];
      if (stage.kind === 'knockout') {
        if (next) issue(i, 'A knockout can only be the last stage.');
        if (stage.settings.format === 'playoffs' && stage.settings.thirdPlace) {
          issue(i, 'Playoffs have no match for third place.');
        }
        continue;
      }

      if (new Set(stage.groups.map((g) => g.toLowerCase())).size !== stage.groups.length) {
        issue(i, 'Give every group a different name.');
      }
      const through = teamsThrough(stage);
      if (!next) {
        if (through > 0) issue(i, 'Nobody goes through from the last stage.');
        continue;
      }
      if (stage.settings.through.bestNext >= stage.groups.length && through > 0) {
        issue(i, 'The best next-placed teams must be fewer than the groups.');
      }
      if (through < 2) {
        issue(i, 'At least two teams must go through to the next stage.');
      } else if (next.kind === 'league') {
        if (through < next.groups.length * 2) {
          issue(
            i,
            `${through} teams go through: too few for ${next.groups.length} groups of 2 or more.`,
          );
        }
      } else if (next.settings.format === 'playoffs') {
        if (through !== 4) issue(i, `Playoffs need exactly 4 teams; ${through} go through.`);
      } else if (through > 16) {
        issue(i, `A knockout takes up to 16 teams; ${through} go through.`);
      } else if (next.settings.thirdPlace && through < 4) {
        issue(i + 1, 'A match for third place needs at least 4 teams in the knockout.');
      }
    }
  });
export type TournamentStructure = z.infer<typeof TournamentStructureSchema>;
export type TournamentStructureInput = z.input<typeof TournamentStructureSchema>;

/** "Group A", "Group B"… */
export function groupNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `Group ${String.fromCharCode(65 + i)}`);
}

/** Ready-made structures. */
export const STRUCTURE_PRESETS = {
  league: [{ kind: 'league', name: 'League', groups: ['League'] }],
  leagueFinals: [
    {
      kind: 'league',
      name: 'League',
      groups: ['League'],
      settings: { through: { perGroup: 2 } },
    },
    { kind: 'knockout', name: 'Final' },
  ],
  groupsKnockouts: [
    {
      kind: 'league',
      name: 'Group stage',
      groups: ['Group A', 'Group B'],
      settings: { through: { perGroup: 2 } },
    },
    { kind: 'knockout', name: 'Knockouts' },
  ],
  secondRound: [
    {
      kind: 'league',
      name: 'Group stage',
      groups: ['Group A', 'Group B', 'Group C', 'Group D'],
      settings: { through: { perGroup: 2 } },
    },
    {
      kind: 'league',
      name: 'Second round',
      groups: ['Group 1', 'Group 2'],
      settings: { through: { perGroup: 2 } },
    },
    { kind: 'knockout', name: 'Knockouts' },
  ],
  playoffs: [
    {
      kind: 'league',
      name: 'League',
      groups: ['League'],
      settings: { through: { perGroup: 4 } },
    },
    { kind: 'knockout', name: 'Playoffs', settings: { format: 'playoffs' } },
  ],
  straightKnockout: [{ kind: 'knockout', name: 'Knockout' }],
} as const satisfies Record<string, readonly unknown[]>;
export type StructurePresetKey = keyof typeof STRUCTURE_PRESETS;

/** A fresh, fully defaulted copy of a ready-made structure (safe to edit). */
export function getStructurePreset(key: StructurePresetKey): TournamentStructure {
  return TournamentStructureSchema.parse(structuredClone(STRUCTURE_PRESETS[key]));
}
