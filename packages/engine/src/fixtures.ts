/** One generated fixture. `round`: 1-based; every team plays at most once per round. */
export interface Fixture {
  round: number;
  home: string;
  away: string;
}

export interface RoundRobinOptions {
  /** 1: every team plays every other once. 2: twice, home and away swapped. */
  rounds: 1 | 2;
}

/**
 * Round-robin fixtures by the circle method. With an odd number of teams one team sits out
 * each round. Home and away alternate so each team's home count is within one of its away
 * count where the circle allows. Within a round, matches are ordered so a team doesn't play the last match of one
 * round and the first of the next, where the round sizes allow it. The same teams in the same
 * order always give the same fixtures.
 */
export function roundRobin(teamIds: readonly string[], options: RoundRobinOptions): Fixture[] {
  if (new Set(teamIds).size !== teamIds.length) throw new Error('Each team can be listed once.');
  if (teamIds.length < 2) return [];

  const slots: (string | null)[] = [...teamIds];
  if (slots.length % 2 === 1) slots.push(null);
  const n = slots.length;

  // Home and away from list positions, not from the rounds: with an odd number of teams each is
  // at home to the next half of the list (going round), which balances exactly; with an even
  // number the last team alternates, leaving everyone within one.
  const position = new Map(teamIds.map((id, i) => [id, i]));
  const odd = teamIds.length % 2 === 1 ? teamIds.length : teamIds.length - 1;
  const aIsHome = (a: string, b: string): boolean => {
    const i = position.get(a)!;
    const j = position.get(b)!;
    if (j === odd) return i % 2 === 0;
    if (i === odd) return j % 2 === 1;
    return (j - i + odd) % odd <= (odd - 1) / 2;
  };
  const legs: Fixture[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const round: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = slots[i]!;
      const b = slots[n - 1 - i]!;
      if (a === null || b === null) continue;
      const [home, away] = aIsHome(a, b) ? [a, b] : [b, a];
      round.push({ round: r + 1, home, away });
    }
    legs.push(round);
    // Rotate every slot but the first.
    slots.splice(1, 0, slots.pop()!);
  }

  const rounds = [...legs];
  if (options.rounds === 2) {
    for (const round of legs) {
      rounds.push(round.map((f) => ({ round: f.round + legs.length, home: f.away, away: f.home })));
    }
  }

  const fixtures: Fixture[] = [];
  for (const round of rounds) {
    const last = fixtures.at(-1);
    const clash = (f: Fixture) =>
      last !== undefined && [f.home, f.away].some((t) => t === last.home || t === last.away);
    const start = round.findIndex((f) => !clash(f));
    const shift = start === -1 ? 0 : start;
    fixtures.push(...round.slice(shift), ...round.slice(0, shift));
  }
  return fixtures;
}

/**
 * Deals teams into groups one at a time, in the order given, so group sizes differ by at most
 * one. The engine uses no randomness: for a random draw the app shuffles the teams first.
 */
export function dealIntoGroups(teamIds: readonly string[], groupCount: number): string[][] {
  if (groupCount < 1) throw new Error('There must be at least one group.');
  if (new Set(teamIds).size !== teamIds.length) throw new Error('Each team can be listed once.');
  const groups: string[][] = Array.from({ length: groupCount }, () => []);
  for (const [i, teamId] of teamIds.entries()) groups[i % groupCount]!.push(teamId);
  return groups;
}

export interface GroupFixture extends Fixture {
  /** The id of the group both teams are in. */
  group: string;
}

/**
 * Every group's round robin, played side by side: round 1 of all the groups, then round 2. In a
 * round the groups take turns, which gives teams a rest between their matches.
 */
export function groupFixtures(
  groups: readonly { id: string; teamIds: readonly string[] }[],
  options: RoundRobinOptions,
): GroupFixture[] {
  const everyone = groups.flatMap((g) => g.teamIds);
  if (new Set(everyone).size !== everyone.length) {
    throw new Error('A team can be in only one group.');
  }
  const perGroup = groups.map((g) =>
    roundRobin(g.teamIds, options).map((f) => ({ ...f, group: g.id })),
  );
  const lastRound = Math.max(0, ...perGroup.flat().map((f) => f.round));
  const fixtures: GroupFixture[] = [];
  for (let round = 1; round <= lastRound; round++) {
    const turns = perGroup.map((list) => list.filter((f) => f.round === round));
    for (let i = 0; turns.some((list) => i < list.length); i++) {
      for (const list of turns) if (list[i]) fixtures.push(list[i]!);
    }
  }
  return fixtures;
}
