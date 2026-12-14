import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parsePlayingConditions,
  parseTournamentRules,
  type KnockoutSettings,
  type MatchEvent,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import {
  champion,
  currentStage,
  goingThrough,
  knockoutNote,
  knockoutView,
  placeText,
  suggestedGroups,
  type BracketFixture,
  type BracketTournament,
} from './bracket';
import { groupTables } from './table';

const conditions = parsePlayingConditions(getPreset('t5'));
const stateAfter = (event: MatchEvent) => {
  const result = replay(conditions, [event]);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};
const homeWon = stateAfter({ type: 'matchAwarded', winner: 'home', reason: 'walkover' });
const abandoned = stateAfter({ type: 'inningsEnd', reason: 'abandoned' });

type Stage = BracketTournament['stages'][number];
const league = (
  id: string,
  groups: Record<string, string[]>,
  perGroup = 0,
  carryOver = false,
): Stage => ({
  id,
  kind: 'league',
  name: 'Group stage',
  rounds: 1,
  ownConditions: null,
  settings: { through: { perGroup, bestNext: 0 }, carryOver },
  groups: Object.entries(groups).map(([name, teamIds]) => ({ id: name, name, teamIds })),
  entrants: [],
  planned: [],
});
const knockout = (entrants: string[] = [], settings: Partial<KnockoutSettings> = {}): Stage => ({
  id: 'ko',
  kind: 'knockout',
  name: 'Knockouts',
  rounds: 1,
  ownConditions: null,
  settings: {
    format: 'bracket',
    thirdPlace: false,
    ifTied: 'superOver',
    ifNoResult: 'higherPlaced',
    ...settings,
  },
  groups: [],
  entrants,
  planned: [],
});
const cup = (...stages: Stage[]): BracketTournament => ({
  status: 'live',
  rules: parseTournamentRules({ schemaVersion: 1, name: 'Standard' }),
  draws: [],
  champion_team_id: null,
  teams: ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'].map((id) => ({ id, name: id.toUpperCase() })),
  stages,
});
let n = 0;
const groupMatch = (
  group: string,
  home: string,
  away: string,
  state: BracketFixture['state'] = homeWon,
  stage = 's1',
): BracketFixture => ({
  id: `m${++n}`,
  stage_id: stage,
  group_id: group,
  bracket_key: null,
  home_team_id: home,
  away_team_id: away,
  state,
});
const koMatch = (
  key: string,
  home: string,
  away: string,
  state: BracketFixture['state'] = null,
): BracketFixture => ({
  ...groupMatch('', home, away, state, 'ko'),
  group_id: null,
  bracket_key: key,
});
const groups = league('s1', { 'Group A': ['a1', 'a2', 'a3'], 'Group B': ['b1', 'b2', 'b3'] }, 2);
/** Every group finishes in number order. */
const groupsPlayed = [
  groupMatch('Group A', 'a1', 'a2'),
  groupMatch('Group A', 'a1', 'a3'),
  groupMatch('Group A', 'a2', 'a3'),
  groupMatch('Group B', 'b1', 'b2'),
  groupMatch('Group B', 'b1', 'b3'),
  groupMatch('Group B', 'b2', 'b3'),
];
const view = (t: BracketTournament, fixtures: BracketFixture[]) =>
  knockoutView(t, t.stages.length - 1, fixtures, groupTables(t, fixtures));
const pairs = (v: ReturnType<typeof view>) =>
  v.matches.map((m) => `${m.label}: ${m.home.text} v ${m.away.text}`);

describe('before the groups are over', () => {
  it('shows where each team comes from, and suggests nobody', () => {
    const t = cup(groups, knockout([], { thirdPlace: true }));
    const v = view(t, [...groupsPlayed.slice(1), groupMatch('Group A', 'a1', 'a2', null)]);
    expect(pairs(v)).toEqual([
      'Semi-final 1: Winner Group A v Runner-up Group B',
      'Semi-final 2: Winner Group B v Runner-up Group A',
      'Third-place match: Loser Semi-final 1 v Loser Semi-final 2',
      'Final: Winner Semi-final 1 v Winner Semi-final 2',
    ]);
    expect(v.from).toMatchObject({ done: false, left: 1 });
    expect(v.entrants.every((e) => e.suggested === null)).toBe(true);
    expect(v.matches.some((m) => m.ready)).toBe(false);
  });

  it('isn’t over while a group has no matches at all', () => {
    const t = cup(groups, knockout());
    expect(view(t, groupsPlayed.slice(0, 3)).from!.done).toBe(false);
  });

  it('a single group and lower places read naturally', () => {
    const one = { name: 'League', groups: [groups.groups[0]!] };
    expect(placeText({ type: 'group', group: 0, position: 2 }, one)).toBe('2nd in League');
    expect(placeText({ type: 'group', group: 1, position: 3 }, groups)).toBe('3rd Group B');
    expect(placeText({ type: 'next', rank: 1 }, groups)).toBe('Best next-placed team');
    expect(placeText({ type: 'next', rank: 2 }, groups)).toBe('2nd best next-placed team');
  });
});

describe('confirming who goes through', () => {
  it('suggests the teams from the final tables', () => {
    const v = view(cup(groups, knockout()), groupsPlayed);
    expect(v.confirmed).toBe(false);
    expect(v.entrants).toEqual([
      { text: 'Winner Group A', suggested: 'a1' },
      { text: 'Winner Group B', suggested: 'b1' },
      { text: 'Runner-up Group A', suggested: 'a2' },
      { text: 'Runner-up Group B', suggested: 'b2' },
    ]);
  });

  it('a group too small for its places makes a smaller bracket', () => {
    const small = league('s1', { 'Group A': ['a1', 'a2', 'a3'], 'Group B': ['b1', 'b2'] }, 3);
    const v = view(cup(small, knockout()), [...groupsPlayed.slice(0, 3), groupsPlayed[3]!]);
    expect(v.entrants).toHaveLength(5);
    expect(v.matches).toHaveLength(4);
  });

  it('says why there can’t be a bracket', () => {
    const t = cup(league('s1', { A: ['a1', 'a2', 'a3'] }, 4), knockout([], { format: 'playoffs' }));
    expect(view(t, []).problem).toBe('Playoffs need exactly 4 teams; there are 3.');
    expect(view({ ...cup(knockout()), teams: [] }, []).problem).toMatch(/at least two teams/);
  });

  it('spreads teams over the groups of a second round', () => {
    const t = cup(groups, league('s2', { X: [], Y: [] }));
    const from = goingThrough(t, 1, groupTables(t, groupsPlayed))!;
    expect(suggestedGroups(from, ['X', 'Y'])).toEqual({ a1: 'X', b1: 'Y', a2: 'Y', b2: 'X' });
  });

  it('a straight knockout takes every team, in the organizer’s order', () => {
    const v = view(cup(knockout()), []);
    expect(v.from).toBeNull();
    expect(v.entrants).toHaveLength(6);
    expect(pairs(v)[0]).toBe('Quarter-final 1: Team 4 v Team 5');
  });
});

describe('the knockout as results come in', () => {
  const entrants = ['a1', 'b1', 'a2', 'b2'];
  const t = cup(groups, knockout(entrants));

  it('fills the final and says when its teams can be confirmed', () => {
    const first = view(t, [
      ...groupsPlayed,
      koMatch('SF1', 'a1', 'b2', homeWon),
      koMatch('SF2', 'b1', 'a2'),
    ]);
    expect(first.confirmed).toBe(true);
    expect(pairs(first).at(-1)).toBe('Final: A1 v Winner Semi-final 2');
    expect(first.matches.at(-1)!.ready).toBe(false);
    const both = view(t, [
      ...groupsPlayed,
      koMatch('SF1', 'a1', 'b2', homeWon),
      koMatch('SF2', 'b1', 'a2', homeWon),
    ]);
    expect(pairs(both).at(-1)).toBe('Final: A1 v B1');
    expect(both.matches.at(-1)!.ready).toBe(true);
  });

  it('rained off: the team placed higher goes through, or the organizer decides', () => {
    const semis = [
      ...groupsPlayed,
      koMatch('SF1', 'b2', 'a1', abandoned),
      koMatch('SF2', 'b1', 'a2', homeWon),
    ];
    const v = view(t, semis);
    expect(v.matches[0]!.outcome).toMatchObject({ winner: 'a1', by: 'higherPlaced' });
    const note = (x: typeof v, i: number) => knockoutNote(x.matches[i]!, 'Group stage', String);
    expect(note(v, 0)).toBe('a1 go through: placed higher in Group stage.');
    expect(note(v, 1)).toBeNull();
    const ask = view(cup(groups, knockout(entrants, { ifNoResult: 'organizer' })), semis);
    expect(ask.matches[0]!.outcome).toBeNull();
    expect(note(ask, 0)).toBe('No winner: the organizer decides who goes through.');
    expect(ask.matches.at(-1)).toMatchObject({ ready: true, home: { teamId: null } });
  });

  it('keeps the teams the organizer confirmed, whatever the results say', () => {
    const v = view(t, [
      ...groupsPlayed,
      koMatch('SF1', 'a1', 'b2', homeWon),
      koMatch('SF2', 'b1', 'a2', homeWon),
      koMatch('F', 'b2', 'b1'),
    ]);
    expect(pairs(v).at(-1)).toBe('Final: B2 v B1');
  });

  it('names the champions of a finished tournament', () => {
    const played = (final: BracketFixture['state']) => [
      ...groupsPlayed,
      koMatch('SF1', 'a1', 'b2', homeWon),
      koMatch('SF2', 'b1', 'a2', homeWon),
      koMatch('F', 'a1', 'b1', final),
    ];
    const winner = (x: BracketTournament, fixtures: BracketFixture[]) =>
      champion(x, fixtures, groupTables(x, fixtures));
    const done = { ...t, status: 'completed' };
    expect(winner(t, played(homeWon))).toBeNull();
    expect(winner(done, played(homeWon))).toBe('a1');
    // Both won their group with the same record, so neither was placed higher.
    expect(winner(done, played(abandoned))).toBeNull();
    expect(view(done, played(abandoned)).undecidedFinal).toBe(true);
    expect(winner({ ...done, champion_team_id: 'b1' }, played(abandoned))).toBe('b1');
    // A pick from before the final was played again doesn't count any more.
    expect(winner({ ...done, champion_team_id: 'b1' }, played(homeWon))).toBe('a1');
  });

  it('a league decides its own champions, and the last league after a round of groups', () => {
    const one = { ...cup(league('s1', { A: ['a1', 'a2'] })), status: 'completed' };
    const won = [groupMatch('A', 'a1', 'a2')];
    expect(champion(one, won, groupTables(one, won))).toBe('a1');
    expect(champion(one, [], groupTables(one, []))).toBeNull();
    const two = {
      ...cup(groups, { ...league('s2', { X: ['a1', 'b1'] }), name: 'Second round' }),
      status: 'completed',
    };
    const last = [...groupsPlayed, groupMatch('X', 'b1', 'a1', homeWon, 's2')];
    expect(champion(two, last, groupTables(two, last))).toBe('b1');
  });
});

describe('the stage being played', () => {
  it('moves on when the stage before is over', () => {
    const t = cup(groups, knockout());
    const at = (fixtures: BracketFixture[]) => currentStage(t, fixtures, groupTables(t, fixtures));
    expect(at([])).toBe(0);
    expect(at(groupsPlayed.slice(1))).toBe(1);
    expect(at([...groupsPlayed, groupMatch('Group A', 'a3', 'a1', null)])).toBe(0);
    expect(at(groupsPlayed)).toBe(1);
  });
});

describe('points carried into a second round', () => {
  const second = (carryOver: boolean): Stage => ({
    ...league('s2', { X: ['a1', 'a2', 'b1', 'b2'] }, 0, carryOver),
    name: 'Second round',
  });
  const points = (carryOver: boolean) => {
    const t = cup(groups, second(carryOver));
    const table = groupTables(t, groupsPlayed).find((x) => x.stageId === 's2')!;
    return Object.fromEntries(table.rows.map((r) => [r.teamId, r.points]));
  };

  it('counts only the matches between teams that went through together', () => {
    expect(points(true)).toEqual({ a1: 2, b1: 2, a2: 0, b2: 0 });
    expect(points(false)).toEqual({ a1: 0, b1: 0, a2: 0, b2: 0 });
  });

  it('doesn’t count them as matches of this stage', () => {
    const t = cup(groups, second(true));
    const table = groupTables(t, groupsPlayed).find((x) => x.stageId === 's2')!;
    expect(table).toMatchObject({ played: 0, remaining: 0, carriedFrom: 'Group stage' });
  });
});
