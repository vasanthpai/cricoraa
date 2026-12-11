import { describe, expect, it } from 'vitest';
import { roundRobin } from '../src/fixtures';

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
