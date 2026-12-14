import { describe, expect, it } from 'vitest';
import {
  getStructurePreset,
  groupNames,
  STRUCTURE_PRESETS,
  teamsThrough,
  TournamentStructureSchema,
  type StructurePresetKey,
  type TournamentStructureInput,
} from './tournament-structure';

const problems = (structure: TournamentStructureInput): string[] => {
  const result = TournamentStructureSchema.safeParse(structure);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};
const league = (groups: number, perGroup = 0, bestNext = 0) => ({
  kind: 'league' as const,
  name: 'Groups',
  groups: groupNames(groups),
  settings: { through: { perGroup, bestNext } },
});
const knockout = (settings = {}) => ({ kind: 'knockout' as const, name: 'Finals', settings });

describe('tournament structure', () => {
  it.each(Object.keys(STRUCTURE_PRESETS) as StructurePresetKey[])('preset %s is valid', (key) => {
    expect(getStructurePreset(key).length).toBeGreaterThan(0);
  });

  it('fills in defaults: one round, the tournament’s format, a plain bracket', () => {
    const [stage, final] = getStructurePreset('leagueFinals');
    expect(stage).toMatchObject({ rounds: 1, playingConditions: null });
    expect(final).toMatchObject({ settings: { format: 'bracket', thirdPlace: false } });
  });

  it('gives each caller its own copy', () => {
    getStructurePreset('league')[0]!.name = 'Changed';
    expect(getStructurePreset('league')[0]!.name).toBe('League');
  });

  it('counts the teams going through, with the best of the next-placed', () => {
    const [stage] = TournamentStructureSchema.parse([league(3, 2, 2), knockout()]);
    expect(stage!.kind === 'league' && teamsThrough(stage!)).toBe(8);
  });

  it('needs a next stage for teams to go through to, and teams for a next stage', () => {
    expect(problems([league(2, 2)])).toEqual(['Nobody goes through from the last stage.']);
    expect(problems([league(1, 1), knockout()])).toEqual([
      'At least two teams must go through to the next stage.',
    ]);
  });

  it('checks the next stage can take the teams', () => {
    expect(problems([league(1, 3), knockout({ format: 'playoffs' })])).toEqual([
      'Playoffs need exactly 4 teams; 3 go through.',
    ]);
    expect(problems([league(8, 3), knockout()])).toEqual([
      'A knockout takes up to 16 teams; 24 go through.',
    ]);
    expect(problems([league(2, 1), league(2)])).toEqual([
      '2 teams go through: too few for 2 groups of 2 or more.',
    ]);
    expect(problems([league(1, 2), knockout({ thirdPlace: true })])).toEqual([
      'A match for third place needs at least 4 teams in the knockout.',
    ]);
  });

  it('a best next-placed team only makes sense between groups', () => {
    expect(problems([league(2, 1, 2), knockout()])).toEqual([
      'The best next-placed teams must be fewer than the groups.',
    ]);
  });

  it('ends with the knockout', () => {
    expect(problems([league(1, 2), knockout(), league(1)])).toEqual([
      'A knockout can only be the last stage.',
    ]);
  });

  it('needs different group names', () => {
    const stage = { ...league(2), groups: ['Group A', 'group a'] };
    expect(problems([stage])).toEqual(['Give every group a different name.']);
  });

  it('a stage can have its own format', () => {
    const structure = getStructurePreset('leagueFinals');
    expect(
      problems([
        structure[0]!,
        { ...structure[1]!, playingConditions: { schemaVersion: 1, name: 'Bad' } } as never,
      ]),
    ).not.toEqual([]);
  });
});
