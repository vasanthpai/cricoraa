import { describe, expect, it } from 'vitest';
import { dealIntoGroups, groupFixtures, roundRobin } from '../src/fixtures';

const teams = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);
const pairKey = (a: string, b: string) => [a, b].sort().join('-');

describe('round robin', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10, 12])('%i teams, once: every pair meets once', (n) => {
    const fixtures = roundRobin(teams(n), { rounds: 1 });
    expect(fixtures).toHaveLength((n * (n - 1)) / 2);
    const pairs = new Set(fixtures.map((f) => pairKey(f.home, f.away)));
    expect(pairs.size).toBe(fixtures.length);
    expect(fixtures.every((f) => f.home !== f.away)).toBe(true);
  });

  it.each([3, 4, 5, 6, 7, 8, 10])('%i teams: one match per team per round', (n) => {
    const fixtures = roundRobin(teams(n), { rounds: 2 });
    const rounds = new Map<number, string[]>();
    for (const f of fixtures) rounds.set(f.round, [...(rounds.get(f.round) ?? []), f.home, f.away]);
    for (const playing of rounds.values()) expect(new Set(playing).size).toBe(playing.length);
    expect(rounds.size).toBe(2 * (n % 2 === 0 ? n - 1 : n));
  });

  it.each([4, 5, 6, 7, 8, 10])('%i teams: home and away are balanced', (n) => {
    const once = roundRobin(teams(n), { rounds: 1 });
    for (const t of teams(n)) {
      const home = once.filter((f) => f.home === t).length;
      const away = once.filter((f) => f.away === t).length;
      expect(Math.abs(home - away)).toBeLessThanOrEqual(1);
    }
  });

  it('twice: every pair meets twice, each side at home once', () => {
    const fixtures = roundRobin(teams(6), { rounds: 2 });
    expect(fixtures).toHaveLength(30);
    const homeOf = new Map<string, string[]>();
    for (const f of fixtures) {
      const key = pairKey(f.home, f.away);
      homeOf.set(key, [...(homeOf.get(key) ?? []), f.home]);
    }
    for (const homes of homeOf.values()) {
      expect(homes).toHaveLength(2);
      expect(new Set(homes).size).toBe(2);
    }
  });

  it.each([6, 7, 8, 9, 10, 12])('%i teams: nobody plays two matches in a row', (n) => {
    const fixtures = roundRobin(teams(n), { rounds: 2 });
    for (let i = 1; i < fixtures.length; i++) {
      const a = fixtures[i - 1]!;
      const b = fixtures[i]!;
      expect([b.home, b.away].some((t) => t === a.home || t === a.away)).toBe(false);
    }
  });

  it('is deterministic and keeps rounds in order', () => {
    const a = roundRobin(teams(8), { rounds: 2 });
    expect(roundRobin(teams(8), { rounds: 2 })).toEqual(a);
    const roundsInOrder = a.map((f) => f.round);
    expect([...roundsInOrder].sort((x, y) => x - y)).toEqual(roundsInOrder);
  });

  it('rejects a team listed twice', () => {
    expect(() => roundRobin(['A', 'A', 'B'], { rounds: 1 })).toThrow();
  });
});

describe('dealing teams into groups', () => {
  it('deals one at a time, so groups differ by at most one team', () => {
    expect(dealIntoGroups(teams(8), 2)).toEqual([
      ['T1', 'T3', 'T5', 'T7'],
      ['T2', 'T4', 'T6', 'T8'],
    ]);
    expect(dealIntoGroups(teams(10), 4).map((g) => g.length)).toEqual([3, 3, 2, 2]);
    expect(dealIntoGroups(teams(2), 3)).toEqual([['T1'], ['T2'], []]);
  });

  it('needs at least one group, and each team once', () => {
    expect(() => dealIntoGroups(teams(4), 0)).toThrow();
    expect(() => dealIntoGroups(['A', 'A'], 2)).toThrow();
  });
});

describe('group fixtures', () => {
  const groups = (sizes: number[]) =>
    sizes.map((size, g) => ({
      id: `g${g + 1}`,
      teamIds: Array.from({ length: size }, (_, i) => `g${g + 1}t${i + 1}`),
    }));

  it.each([[[4, 4]], [[3, 4, 5]], [[5, 5, 5, 5]], [[2, 6]]])(
    'groups of %j: each group plays its own round robin',
    (sizes) => {
      const fixtures = groupFixtures(groups(sizes), { rounds: 1 });
      for (const group of groups(sizes)) {
        const own = fixtures
          .filter((f) => f.group === group.id)
          .map((f) => pairKey(f.home, f.away));
        expect(own.sort()).toEqual(
          roundRobin(group.teamIds, { rounds: 1 })
            .map((f) => pairKey(f.home, f.away))
            .sort(),
        );
      }
      expect(fixtures.every((f) => f.home.startsWith(f.group) && f.away.startsWith(f.group))).toBe(
        true,
      );
    },
  );

  it('plays the groups side by side: round by round, taking turns', () => {
    const fixtures = groupFixtures(groups([4, 4]), { rounds: 1 });
    expect(fixtures.map((f) => `${f.round}${f.group}`)).toEqual([
      ...['1g1', '1g2', '1g1', '1g2'],
      ...['2g1', '2g2', '2g1', '2g2'],
      ...['3g1', '3g2', '3g1', '3g2'],
    ]);
  });

  it.each([[[3, 3]], [[4, 4]], [[5, 5, 5]], [[4, 4, 4, 4]]])(
    'equal groups of %j: nobody plays two matches in a row',
    (sizes) => {
      const fixtures = groupFixtures(groups(sizes), { rounds: 2 });
      for (let i = 1; i < fixtures.length; i++) {
        const a = fixtures[i - 1]!;
        const b = fixtures[i]!;
        expect([b.home, b.away].some((t) => t === a.home || t === a.away)).toBe(false);
      }
    },
  );

  it('one group is an ordinary round robin', () => {
    const [group] = groups([6]);
    expect(groupFixtures([group!], { rounds: 2 })).toEqual(
      roundRobin(group!.teamIds, { rounds: 2 }).map((f) => ({ ...f, group: 'g1' })),
    );
  });

  it('rejects a team in two groups', () => {
    expect(() =>
      groupFixtures(
        [
          { id: 'g1', teamIds: ['A', 'B'] },
          { id: 'g2', teamIds: ['B', 'C'] },
        ],
        { rounds: 1 },
      ),
    ).toThrow();
  });
});
