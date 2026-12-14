import { STRUCTURE_PRESETS, type StructurePresetKey } from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import { rulesFormFor } from '../matches/setup';
import {
  drawGroups,
  formFromPreset,
  formFromStages,
  groupsProblem,
  knockoutRounds,
  leagueText,
  stageSummary,
  structureFrom,
  teamCountWarning,
  teamsInto,
  throughText,
  withGroupCount,
  withStageAdded,
  type SavedStage,
  type StageForm,
} from './structure';

const saved = (form: StageForm[]) => {
  const result = structureFrom(form);
  if (!result.ok) throw new Error([...result.problems.values()].join(' '));
  return result.stages;
};
const problemsOf = (form: StageForm[]) => {
  const result = structureFrom(form);
  return result.ok ? [] : [...result.problems];
};

describe('the structure form', () => {
  it.each(Object.keys(STRUCTURE_PRESETS) as StructurePresetKey[])('%s can be saved', (key) => {
    expect(problemsOf(formFromPreset(key))).toEqual([]);
  });

  it('saves stages with their groups and who goes through', () => {
    const [groups, knockout] = saved(formFromPreset('groupsKnockouts'));
    expect(groups).toMatchObject({
      id: null,
      kind: 'league',
      settings: { through: { perGroup: 2, bestNext: 0 } },
      groups: [
        { id: null, name: 'Group A' },
        { id: null, name: 'Group B' },
      ],
    });
    expect(knockout).toMatchObject({ kind: 'knockout', groups: [], playingConditions: null });
  });

  it('nobody goes through from the last stage, whatever was set before', () => {
    const [league] = saved([formFromPreset('groupsKnockouts')[0]!]);
    expect(league!.settings).toEqual({
      through: { perGroup: 0, bestNext: 0 },
      carryOver: false,
    });
  });

  it('a straight knockout leaves ties and rain to the organizer: nobody was placed higher', () => {
    const form = formFromPreset('straightKnockout');
    form[0]!.ifTied = 'higherPlaced';
    expect(saved(form)[0]!.settings).toMatchObject({
      ifTied: 'organizer',
      ifNoResult: 'organizer',
    });
    expect(teamCountWarning(form, 17)).toMatch(/up to 16 teams/);
    expect(teamCountWarning(form, 5)).toBeNull();
  });

  it('only a later round can carry results over', () => {
    const form = formFromPreset('secondRound');
    form[0]!.carryOver = true;
    form[1]!.carryOver = true;
    const stages = saved(form);
    expect(stages[0]!.settings).toMatchObject({ carryOver: false });
    expect(stages[1]!.settings).toMatchObject({ carryOver: true });
    expect(stageSummary(form, 1, 16)).toBe('8 teams; those that met before don’t meet again');
  });

  it('a third-place match is dropped with playoffs', () => {
    const form = formFromPreset('playoffs');
    form[1]!.thirdPlace = true;
    expect(saved(form)[1]!.settings).toMatchObject({ format: 'playoffs', thirdPlace: false });
  });

  it('says which stage has a problem', () => {
    const form = formFromPreset('playoffs');
    form[0]!.perGroup = 3;
    form[1]!.name = ' ';
    expect(new Map(problemsOf(form))).toEqual(
      new Map([
        [0, 'Playoffs need exactly 4 teams; 3 go through.'],
        [1, 'Give every stage a name.'],
      ]),
    );
  });

  it('a stage’s own format is checked like the tournament’s', () => {
    const form = formFromPreset('leagueFinals');
    form[1]!.conditions = { presetKey: 't10', rules: rulesFormFor('t10') };
    expect(saved(form)[1]!.playingConditions).toMatchObject({ name: 'T10', oversPerInnings: 10 });
    form[1]!.conditions.rules.oversPerInnings = '0';
    expect(problemsOf(form)).toEqual([[1, 'Fix the rules marked above.']]);
  });

  it('round-trips a saved structure with its ids and changed rules', () => {
    const form = formFromPreset('secondRound');
    form[2]!.conditions = {
      presetKey: 't8TennisBall',
      rules: { ...rulesFormFor('t8TennisBall'), oversPerInnings: '7' },
    };
    const stages = saved(form).map((s, i) => ({
      id: `s${i}`,
      kind: s.kind,
      name: s.name,
      rounds: s.rounds,
      settings: s.settings,
      ownConditions: s.playingConditions,
      groups: s.groups.map((g, j) => ({ id: `s${i}g${j}`, name: g.name, teamIds: [] })),
    })) as SavedStage[];
    const again = saved(formFromStages(stages));
    expect(again.map((s) => s.id)).toEqual(['s0', 's1', 's2']);
    expect(again[0]!.groups.map((g) => g.id)).toEqual(['s0g0', 's0g1', 's0g2', 's0g3']);
    expect(again[2]!.playingConditions).toEqual(saved(form)[2]!.playingConditions);
  });
});

describe('changing stages', () => {
  it('adds and removes groups, keeping the ones there', () => {
    const [league] = formFromPreset('league');
    const three = withGroupCount(league!, 3);
    expect(three.groups.map((g) => g.name)).toEqual(['Group A', 'Group B', 'Group C']);
    three.groups[0]!.name = 'North';
    expect(withGroupCount(three, 4).groups.map((g) => g.name)).toEqual([
      'North',
      'Group B',
      'Group C',
      'Group A',
    ]);
    expect(withGroupCount({ ...three, bestNext: 2 }, 2)).toMatchObject({ bestNext: 1 });
  });

  it('a new round of groups goes before the knockout', () => {
    const form = withStageAdded(formFromPreset('groupsKnockouts'), 'league');
    expect(form.map((s) => s.name)).toEqual(['Group stage', 'Second round', 'Knockouts']);
    expect(withStageAdded(formFromPreset('league'), 'knockout').map((s) => s.kind)).toEqual([
      'league',
      'knockout',
    ]);
  });
});

describe('describing a structure', () => {
  it('names the knockout rounds', () => {
    const bracket = { format: 'bracket' as const, thirdPlace: false };
    expect(knockoutRounds(2, bracket)).toBe('Final');
    expect(knockoutRounds(4, { ...bracket, thirdPlace: true })).toBe(
      'Semi-finals, third-place match and final',
    );
    expect(knockoutRounds(6, bracket)).toBe('Quarter-finals, semi-finals and final');
    expect(knockoutRounds(16, bracket)).toBe('Round of 16, quarter-finals, semi-finals and final');
  });

  it('counts groups and matches', () => {
    expect(leagueText(1, 1, 5)).toBe('5 teams, 10 matches');
    expect(leagueText(2, 1, 8)).toBe('2 groups of 4, 12 matches');
    expect(leagueText(2, 2, 7)).toBe('2 groups of 3 or 4, 18 matches');
  });

  it('sums up each stage, with byes in an uneven bracket', () => {
    const form = formFromPreset('groupsKnockouts');
    form[0] = withGroupCount(form[0]!, 3);
    expect(stageSummary(form, 0, 9)).toBe('3 groups of 3, 9 matches');
    expect(stageSummary(form, 1, 9)).toBe(
      '6 teams: quarter-finals, semi-finals and final (2 teams skip the first round)',
    );
  });

  it('warns when the teams so far don’t fit', () => {
    const form = formFromPreset('groupsKnockouts');
    expect(teamCountWarning(form, 8)).toBeNull();
    expect(teamCountWarning(form, 3)).toBe('2 groups need at least 4 teams. You have 3.');
    form[0]!.perGroup = 3;
    expect(teamCountWarning(form, 5)).toMatch(/the smallest group has 2/);
  });

  it('says who goes through from a saved stage', () => {
    const stage = (perGroup: number, bestNext: number, groups: number): SavedStage => ({
      id: 's',
      kind: 'league',
      name: 'Groups',
      rounds: 1,
      ownConditions: null,
      settings: { through: { perGroup, bestNext }, carryOver: false },
      groups: Array.from({ length: groups }, (_, i) => ({
        id: `${i}`,
        name: `${i}`,
        teamIds: [],
      })),
    });
    expect(throughText(stage(2, 0, 2))).toBe('top 2 of each group');
    expect(throughText(stage(4, 0, 1))).toBe('top 4');
    expect(throughText(stage(1, 1, 3))).toBe('winner of each group and the best next-placed team');
    expect(throughText(stage(2, 2, 3))).toBe(
      'top 2 of each group and the best 2 next-placed teams',
    );
    expect(throughText(stage(0, 0, 1))).toBeNull();
    expect(teamsInto([stage(2, 2, 3), stage(0, 0, 1)], 1, 12)).toBe(8);
    expect(teamsInto([stage(2, 2, 3)], 0, 12)).toBe(12);
  });
});

describe('teams in groups', () => {
  const teams = Array.from({ length: 10 }, (_, i) => `t${i}`);

  it('draws every team into a group, as evenly as possible', () => {
    const placement = drawGroups(teams, ['a', 'b', 'c']);
    expect(Object.keys(placement).sort()).toEqual(teams);
    const sizes = ['a', 'b', 'c'].map((g) => Object.values(placement).filter((x) => x === g));
    expect(sizes.map((s) => s.length)).toEqual([4, 3, 3]);
  });

  it('gives every team the same chance of each group', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const inA = new Map(teams.map((t) => [t, 0]));
    for (let i = 0; i < 4000; i++) {
      const placement = drawGroups(teams, ['a', 'b'], random);
      for (const t of teams) if (placement[t] === 'a') inA.set(t, inA.get(t)! + 1);
    }
    for (const count of inA.values()) expect(Math.abs(count / 4000 - 0.5)).toBeLessThan(0.04);
  });

  it('says what is missing before fixtures can be made', () => {
    const group = (name: string, ...teamIds: string[]) => ({ name, teamIds });
    expect(groupsProblem([group('A', 'x', 'y'), group('B', 'z')], 4)).toBe(
      '1 team isn’t in a group yet.',
    );
    expect(groupsProblem([group('A', 'x', 'y'), group('B', 'z')], 3)).toBe(
      'B needs at least two teams.',
    );
    expect(groupsProblem([group('A', 'x', 'y')], 2)).toBeNull();
  });
});
