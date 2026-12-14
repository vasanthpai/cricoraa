import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parsePlayingConditions,
  parseTournamentRules,
  type MatchEvent,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import {
  champion,
  groupTables,
  offFieldResult,
  recordDraw,
  resultEvent,
  tieBreakText,
  type TableFixture,
  type TableTournament,
} from './table';

const conditions = parsePlayingConditions(getPreset('t5'));
const stateAfter = (...events: MatchEvent[]) => {
  const result = replay(conditions, events);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};
const wonBy = (winner: 'home' | 'away') =>
  stateAfter({ type: 'matchAwarded', winner, reason: 'walkover' });
const abandoned = stateAfter({ type: 'inningsEnd', reason: 'abandoned' });

const tournament = (over: Partial<TableTournament> = {}): TableTournament => ({
  status: 'live',
  rules: parseTournamentRules({ schemaVersion: 1, name: 'Standard' }),
  draws: [],
  groups: [{ id: 'g1', name: 'League' }],
  teams: ['a', 'b', 'c'].map((id) => ({ id, groupId: 'g1' })),
  ...over,
});
const fixture = (
  id: string,
  home: string,
  away: string,
  state: TableFixture['state'] = null,
  groupId: string | null = 'g1',
): TableFixture => ({ id, home_team_id: home, away_team_id: away, group_id: groupId, state });

const order = (table: ReturnType<typeof groupTables>[number]) =>
  table.rows.map((r) => [r.teamId, r.points]);

describe('groupTables', () => {
  it('ranks the teams from the match snapshots and counts what is left', () => {
    const [table] = groupTables(tournament(), [
      fixture('1', 'a', 'b', wonBy('away')),
      fixture('2', 'a', 'c', abandoned),
      fixture('3', 'b', 'c'),
    ]);
    expect(order(table!)).toEqual([
      ['b', 2],
      ['a', 1],
      ['c', 1],
    ]);
    expect(table).toMatchObject({ played: 2, remaining: 1 });
  });

  it('keeps one table per group, each with only its own matches', () => {
    const tables = groupTables(
      tournament({
        groups: [
          { id: 'g1', name: 'Group A' },
          { id: 'g2', name: 'Group B' },
        ],
        teams: [
          { id: 'a', groupId: 'g1' },
          { id: 'b', groupId: 'g1' },
          { id: 'c', groupId: 'g2' },
          { id: 'd', groupId: 'g2' },
        ],
      }),
      [
        fixture('1', 'a', 'b', wonBy('home'), 'g1'),
        fixture('2', 'c', 'd', wonBy('away'), 'g2'),
        // A match across groups counts in neither table.
        fixture('3', 'a', 'c', wonBy('away'), null),
      ],
    );
    expect(tables.map((t) => [t.name, order(t)])).toEqual([
      [
        'Group A',
        [
          ['a', 2],
          ['b', 0],
        ],
      ],
      [
        'Group B',
        [
          ['d', 2],
          ['c', 0],
        ],
      ],
    ]);
  });

  it('puts teams and matches without a group into a single group', () => {
    const [table] = groupTables(
      tournament({
        teams: [
          { id: 'a', groupId: null },
          { id: 'b', groupId: null },
        ],
      }),
      [fixture('1', 'a', 'b', wonBy('home'), null)],
    );
    expect(order(table!)).toEqual([
      ['a', 2],
      ['b', 0],
    ]);
  });

  it('asks for a draw of lots only once every match in the group is over', () => {
    const level = [fixture('1', 'a', 'b', abandoned)];
    const two = tournament({
      teams: [
        { id: 'a', groupId: 'g1' },
        { id: 'b', groupId: 'g1' },
      ],
    });
    expect(groupTables(two, level)[0]!.needsDraw).toEqual([['a', 'b']]);
    expect(groupTables(two, [...level, fixture('2', 'b', 'a')])[0]!.needsDraw).toEqual([]);
    // Nothing played: level on nothing, so there is nothing to draw.
    expect(groupTables(two, [])[0]!.needsDraw).toEqual([]);
    // The rules don't use a draw: the teams share the place.
    const noLots = { ...two, rules: { ...two.rules, tieBreakers: ['nrr' as const] } };
    expect(groupTables(noLots, level)[0]!.needsDraw).toEqual([]);
  });

  it('uses the recorded draw', () => {
    const two = tournament({
      teams: [
        { id: 'a', groupId: 'g1' },
        { id: 'b', groupId: 'g1' },
      ],
      draws: [['b', 'a']],
    });
    const [table] = groupTables(two, [fixture('1', 'a', 'b', abandoned)]);
    expect(table!.rows.map((r) => r.teamId)).toEqual(['b', 'a']);
    expect(table!.needsDraw).toEqual([]);
    expect(table!.rows[0]!.aboveNext?.by).toBe('drawOfLots');
  });
});

describe('recordDraw', () => {
  it('replaces an earlier draw between the same teams and keeps the others', () => {
    const draws = [
      ['a', 'b'],
      ['c', 'd'],
    ];
    expect(recordDraw(draws, ['b', 'a'])).toEqual([
      ['c', 'd'],
      ['b', 'a'],
    ]);
  });
});

describe('champion', () => {
  const won = [fixture('1', 'a', 'b', wonBy('home')), fixture('2', 'a', 'c', wonBy('home'))];
  it('is the top team of a finished single table', () => {
    const done = tournament({ status: 'completed' });
    expect(champion(done, groupTables(done, won))).toBe('a');
  });
  it('is nobody while it is under way, undecided or not played', () => {
    const live = tournament();
    expect(champion(live, groupTables(live, won))).toBeNull();
    const done = tournament({ status: 'completed' });
    expect(champion(done, groupTables(done, []))).toBeNull();
    const level = [fixture('1', 'a', 'b', abandoned)];
    expect(champion(done, groupTables(done, level))).toBeNull();
  });
});

describe('tieBreakText', () => {
  it('says what decided the place, with both figures', () => {
    const text = (by: Parameters<typeof tieBreakText>[0]['by'], value: number, nextValue: number) =>
      tieBreakText({ by, value, nextValue }, 'Lions', 'Tigers');
    expect(text('nrr', 0.4124, 0.118)).toBe(
      'Lions and Tigers are level on points. Lions are ahead on net run rate (+0.412 v +0.118).',
    );
    expect(text('wins', 3, 2)).toContain('ahead on wins (3 v 2)');
    expect(text('headToHead', 2, 0)).toContain(
      'ahead on points in the matches between the level teams (2 v 0)',
    );
    expect(text('boundaryCount', 40, 31)).toContain('ahead on fours and sixes (40 v 31)');
    expect(text('drawOfLots', 0, -1)).toContain('ahead by a draw of lots.');
  });
  it('shows more decimals when three would look equal', () => {
    expect(tieBreakText({ by: 'nrr', value: 0.41212, nextValue: 0.41208 }, 'A', 'B')).toContain(
      '(+0.41212 v +0.41208)',
    );
  });
});

describe('results without play', () => {
  it('turns the organizer’s choice into an event', () => {
    expect(resultEvent({ kind: 'walkover', winner: 'home' })).toEqual({
      type: 'matchAwarded',
      winner: 'home',
      reason: 'walkover',
    });
    expect(resultEvent({ kind: 'abandoned' })).toEqual({ type: 'inningsEnd', reason: 'abandoned' });
    // Who won must be picked, except when nobody did.
    expect(resultEvent({ kind: 'forfeit' })).toBeNull();
  });

  it('recognises results recorded without a ball', () => {
    expect(offFieldResult(wonBy('home'))).toBe(true);
    expect(offFieldResult(abandoned)).toBe(true);
    expect(offFieldResult(null)).toBe(false);
    const started = stateAfter({
      type: 'inningsStart',
      battingSide: 'home',
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    });
    expect(offFieldResult(started)).toBe(false);
  });
});
