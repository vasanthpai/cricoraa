import {
  getStructurePreset,
  groupNames,
  TournamentStructureSchema,
  type KnockoutSettings,
  type LeagueSettings,
  type PlayingConditions,
  type PresetKey,
  type StructurePresetKey,
} from '@cricoraa/schema';
import { dealIntoGroups } from '@cricoraa/engine';
import {
  bowlingPlan,
  conditionsFrom,
  presetKeyOf,
  rulesFormOf,
  type RulesForm,
} from '../matches/setup';

/** A stage as loaded from the database, its settings filled in with defaults. */
export type SavedStage = {
  id: string;
  name: string;
  /** The stage's own Playing Conditions; `null` = the tournament's. */
  ownConditions: PlayingConditions | null;
  rounds: 1 | 2;
  groups: { id: string; name: string; teamIds: string[] }[];
} & (
  { kind: 'league'; settings: LeagueSettings } | { kind: 'knockout'; settings: KnockoutSettings }
);

/** One stage in the structure editor. Both kinds keep every field, so switching loses nothing. */
export type StageForm = {
  /** The saved stage it edits, or `null` for a new one. */
  id: string | null;
  /** Stable while editing, for React. */
  key: string;
  kind: 'league' | 'knockout';
  name: string;
  rounds: 1 | 2;
  groups: { id: string | null; name: string }[];
  perGroup: number;
  bestNext: number;
  format: 'bracket' | 'playoffs';
  thirdPlace: boolean;
  ifTied: KnockoutSettings['ifTied'];
  ifNoResult: KnockoutSettings['ifNoResult'];
  carryOver: boolean;
  /** The stage's own format as form values; `null` = the tournament's format. */
  conditions: { presetKey: PresetKey; rules: RulesForm } | null;
};

let keys = 0;
const newKey = () => `stage-${++keys}`;

const blank = (): StageForm => ({
  id: null,
  key: newKey(),
  kind: 'league',
  name: '',
  rounds: 1,
  groups: [{ id: null, name: 'League' }],
  perGroup: 2,
  bestNext: 0,
  format: 'bracket',
  thirdPlace: false,
  ifTied: 'superOver',
  ifNoResult: 'higherPlaced',
  carryOver: false,
  conditions: null,
});

export function formFromPreset(key: StructurePresetKey): StageForm[] {
  return getStructurePreset(key).map((stage) => ({
    ...blank(),
    kind: stage.kind,
    name: stage.name,
    ...(stage.kind === 'league'
      ? {
          rounds: stage.rounds,
          groups: stage.groups.map((name) => ({ id: null, name })),
          ...stage.settings.through,
        }
      : stage.settings),
  }));
}

export function formFromStages(stages: readonly SavedStage[]): StageForm[] {
  return stages.map((stage) => ({
    ...blank(),
    id: stage.id,
    kind: stage.kind,
    name: stage.name,
    rounds: stage.rounds,
    ...(stage.kind === 'league'
      ? {
          groups: stage.groups.map(({ id, name }) => ({ id, name })),
          carryOver: stage.settings.carryOver,
          ...stage.settings.through,
        }
      : stage.settings),
    conditions: stage.ownConditions && {
      presetKey: presetKeyOf(stage.ownConditions),
      rules: rulesFormOf(stage.ownConditions),
    },
  }));
}

/** Grows or shrinks the groups, keeping the ones there. One group needs no letter. */
export function withGroupCount(stage: StageForm, count: number): StageForm {
  const groups = stage.groups.slice(0, count);
  if (count > 1 && groups.length === 1 && groups[0]!.name === 'League') {
    groups[0] = { ...groups[0]!, name: 'Group A' };
  }
  for (const name of groupNames(26)) {
    if (groups.length >= count) break;
    if (!groups.some((g) => g.name.trim().toLowerCase() === name.toLowerCase())) {
      groups.push({ id: null, name });
    }
  }
  return { ...stage, groups, bestNext: Math.min(stage.bestNext, count - 1) };
}

/** Adds a round of groups before the knockout, or a knockout at the end. */
export function withStageAdded(form: readonly StageForm[], kind: StageForm['kind']): StageForm[] {
  if (kind === 'knockout') return [...form, { ...blank(), kind, name: 'Knockouts' }];
  const before = form.filter((s) => s.kind === 'league');
  const names = new Set(form.map((s) => s.name.trim()));
  const name =
    ['Second round', 'Third round', 'Fourth round'].find((n) => !names.has(n)) ?? 'Next round';
  return [
    ...before,
    { ...blank(), name, groups: groupNames(2).map((group) => ({ id: null, name: group })) },
    ...form.filter((s) => s.kind === 'knockout'),
  ];
}

/** Teams that go on from this stage; 0 from the last one. */
export function throughFrom(form: readonly StageForm[], index: number): number {
  const stage = form[index];
  if (!stage || stage.kind === 'knockout' || index === form.length - 1) return 0;
  return stage.groups.length * stage.perGroup + stage.bestNext;
}

export type StructureResult =
  | { ok: true; stages: StageToSave[] }
  /** Why it can't be saved yet, by stage (in order). */
  | { ok: false; problems: Map<number, string> };

/** A stage as `save_structure` and `create_tournament` take it. */
export type StageToSave = {
  id: string | null;
  kind: StageForm['kind'];
  name: string;
  rounds: 1 | 2;
  settings: LeagueSettings | KnockoutSettings;
  playingConditions: PlayingConditions | null;
  groups: { id: string | null; name: string }[];
};

/** Checks the editor's stages with the schema and turns them into what is saved. */
export function structureFrom(form: readonly StageForm[]): StructureResult {
  const problems = new Map<number, string>();
  const report = (index: number, message: string) => {
    if (!problems.has(index)) problems.set(index, message);
  };
  const conditions = form.map((stage, i) => {
    if (!stage.conditions) return null;
    const result = conditionsFrom(stage.conditions.presetKey, stage.conditions.rules);
    if (!result.ok) {
      report(i, 'Fix the rules marked above.');
      return null;
    }
    const plan = bowlingPlan(result.value);
    if (plan && plan.bowlersNeeded > result.value.playersPerSide) {
      report(i, 'Not enough players to bowl all the overs. Change the bowling limit.');
    }
    return result.value;
  });

  const parsed = TournamentStructureSchema.safeParse(
    form.map((stage, i) => {
      const last = i === form.length - 1;
      const base = { name: stage.name, playingConditions: conditions[i] ?? null };
      return stage.kind === 'league'
        ? {
            ...base,
            kind: stage.kind,
            rounds: stage.rounds,
            groups: stage.groups.map((g) => g.name),
            settings: {
              through: {
                perGroup: last ? 0 : stage.perGroup,
                bestNext: last ? 0 : stage.bestNext,
              },
              carryOver: i > 0 && stage.carryOver,
            },
          }
        : {
            ...base,
            kind: stage.kind,
            settings: {
              format: stage.format,
              thirdPlace: stage.format === 'bracket' && stage.thirdPlace,
              // Nobody was placed higher before a straight knockout: the organizer decides.
              ifTied: i === 0 && stage.ifTied === 'higherPlaced' ? 'organizer' : stage.ifTied,
              ifNoResult: i === 0 ? 'organizer' : stage.ifNoResult,
            },
          };
    }),
  );
  if (!parsed.success) {
    for (const issue of parsed.error.issues) report(Number(issue.path[0] ?? 0), issue.message);
  }
  if (!parsed.success || problems.size > 0) return { ok: false, problems };

  return {
    ok: true,
    stages: parsed.data.map((stage, i) => ({
      id: form[i]!.id,
      kind: stage.kind,
      name: stage.name,
      rounds: stage.kind === 'league' ? stage.rounds : 1,
      settings: stage.settings,
      playingConditions: stage.playingConditions,
      groups:
        stage.kind === 'league'
          ? stage.groups.map((name, g) => ({ id: form[i]!.groups[g]!.id, name }))
          : [],
    })),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Quarter-finals, semi-finals and final", with the match for third place if there is one. */
export function knockoutRounds(
  teams: number,
  settings: Pick<KnockoutSettings, 'format' | 'thirdPlace'>,
): string {
  if (settings.format === 'playoffs') return 'Qualifier 1, Eliminator, Qualifier 2 and final';
  const rounds = [
    ...(teams > 8 ? ['round of 16'] : []),
    ...(teams > 4 ? ['quarter-finals'] : []),
    ...(teams > 2 ? ['semi-finals'] : []),
    ...(settings.thirdPlace ? ['third-place match'] : []),
  ];
  const text = rounds.length > 0 ? `${rounds.join(', ')} and final` : 'final';
  return text[0]!.toUpperCase() + text.slice(1);
}

/** "2 groups of 4, 12 matches" for a league stage with this many teams. */
export function leagueText(groupCount: number, rounds: 1 | 2, teams: number): string {
  const sizes = Array.from(
    { length: groupCount },
    (_, i) => Math.floor(teams / groupCount) + (i < teams % groupCount ? 1 : 0),
  );
  const matches = sizes.reduce((sum, n) => sum + (n * (n - 1) * rounds) / 2, 0);
  const matchText = plural(matches, 'match', 'matches');
  const [largest, smallest] = [sizes[0]!, sizes.at(-1)!];
  if (groupCount === 1) return `${plural(teams, 'team', 'teams')}, ${matchText}`;
  const size = largest === smallest ? `${largest}` : `${smallest} or ${largest}`;
  return `${groupCount} groups of ${size}, ${matchText}`;
}

/** What a stage amounts to, given the teams in the tournament. */
export function stageSummary(form: readonly StageForm[], index: number, teamCount: number): string {
  const stage = form[index]!;
  const teams = index === 0 ? teamCount : throughFrom(form, index - 1);
  if (stage.kind === 'knockout') {
    const byes = stage.format === 'bracket' && teams > 2 ? nextPowerOfTwo(teams) - teams : 0;
    return (
      `${plural(teams, 'team', 'teams')}: ${knockoutRounds(teams, stage).toLowerCase()}` +
      (byes > 0 ? ` (${plural(byes, 'team skips', 'teams skip')} the first round)` : '')
    );
  }
  return index > 0 && stage.carryOver
    ? `${plural(teams, 'team', 'teams')}; those that met before don’t meet again`
    : leagueText(stage.groups.length, stage.rounds, teams);
}

const nextPowerOfTwo = (n: number) => 2 ** Math.ceil(Math.log2(n));

/** A warning when the teams entered so far don't fit. Not an error: more teams can join. */
export function teamCountWarning(form: readonly StageForm[], teamCount: number): string | null {
  const [first] = form;
  if (!first) return null;
  if (first.kind === 'knockout') {
    if (first.format === 'playoffs') {
      return teamCount === 4 ? null : `Playoffs need exactly 4 teams. You have ${teamCount}.`;
    }
    return teamCount > 16 ? `A knockout takes up to 16 teams. You have ${teamCount}.` : null;
  }
  const groups = first.groups.length;
  const smallest = Math.floor(teamCount / groups);
  if (smallest < 2) {
    return `${plural(groups, 'group needs', 'groups need')} at least ${groups * 2} teams. You have ${teamCount}.`;
  }
  const taken = form.length > 1 ? first.perGroup + (first.bestNext > 0 ? 1 : 0) : 0;
  if (taken > smallest) {
    return `Too few teams: the smallest group has ${smallest}, and ${taken} could go through from a group.`;
  }
  return null;
}

/** Who goes on from a saved stage: "top 2 of each group and the best next-placed team". */
export function throughText(stage: SavedStage): string | null {
  if (stage.kind === 'knockout') return null;
  const { perGroup, bestNext } = stage.settings.through;
  if (perGroup + bestNext === 0) return null;
  const places = [
    ...(perGroup > 0
      ? [
          (perGroup === 1 ? 'winner' : `top ${perGroup}`) +
            (stage.groups.length > 1 ? ' of each group' : ''),
        ]
      : []),
    ...(bestNext > 0
      ? [bestNext === 1 ? 'best next-placed team' : `best ${bestNext} next-placed teams`]
      : []),
  ];
  return places.join(' and the ');
}

/** How many teams a saved stage takes in: all of them, or the ones who went through. */
export function teamsInto(stages: readonly SavedStage[], index: number, teamCount: number): number {
  const previous = stages[index - 1];
  if (!previous) return teamCount;
  if (previous.kind === 'knockout') return 0;
  const { perGroup, bestNext } = previous.settings.through;
  return previous.groups.length * perGroup + bestNext;
}

// ─── Teams in groups ─────────────────────────────────────────────────────────

/** Which group each team is in; `''` while it isn't in one. */
export type Placement = Record<string, string>;

/** The teams in a random order, every order equally likely. */
export function shuffle(teamIds: readonly string[], random: () => number = Math.random): string[] {
  const shuffled = [...teamIds];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

/** A random draw: the teams shuffled, then dealt so the groups differ by at most one team. */
export function drawGroups(
  teamIds: readonly string[],
  groupIds: readonly string[],
  random: () => number = Math.random,
): Placement {
  const placement: Placement = {};
  const dealt = dealIntoGroups(shuffle(teamIds, random), groupIds.length);
  for (const [g, teams] of dealt.entries()) {
    for (const teamId of teams) placement[teamId] = groupIds[g]!;
  }
  return placement;
}

/** Why the stage's matches can't be made yet, or `null`. */
export function groupsProblem(
  groups: readonly { name: string; teamIds: readonly string[] }[],
  teamCount: number,
): string | null {
  const placed = groups.reduce((sum, g) => sum + g.teamIds.length, 0);
  if (placed < teamCount) {
    const left = teamCount - placed;
    return `${plural(left, 'team isn’t', 'teams aren’t')} in a group yet.`;
  }
  const small = groups.find((g) => g.teamIds.length < 2);
  return small ? `${small.name} needs at least two teams.` : null;
}
