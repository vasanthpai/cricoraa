import type { KnockoutSettings, TeamSide, TournamentRules } from '@cricoraa/schema';
import { rankAcross, type StandingsOptions, type StandingsRow } from './standings';
import type { MatchResult } from './types';

/**
 * Who goes through from a league stage, and who meets whom in a knockout (ADR 0017). Pure: the
 * tables and results go in, and the places that can be filled so far come out. The organizer
 * confirms every step in the app.
 */

// ─── Going through ───────────────────────────────────────────────────────────

/** Where a team entering the next stage comes from. */
export type Place =
  /** "2nd in group 1": `group` is the group's index, `position` is 1-based. */
  | { type: 'group'; group: number; position: number }
  /** The best of the next-placed teams across the groups; `rank` is 1-based. */
  | { type: 'next'; rank: number };

export interface Through {
  perGroup: number;
  bestNext: number;
}

/** The places that go through: every group's winner, then the runners-up, … */
export function throughPlaces(groupCount: number, through: Through): Place[] {
  const places: Place[] = [];
  for (let position = 1; position <= through.perGroup; position++) {
    for (let group = 0; group < groupCount; group++) {
      places.push({ type: 'group', group, position });
    }
  }
  for (let rank = 1; rank <= through.bestNext; rank++) places.push({ type: 'next', rank });
  return places;
}

export interface Qualifiers {
  /** The team in each place, in the order of the places; `null` while it isn't settled. */
  teams: (string | null)[];
  /** Next-placed teams from different groups that nothing separates: lots must be drawn. */
  level: string[][];
}

/** Fills the places from the groups' final tables. Teams that share a place don't fill it. */
export function qualifiers(
  rules: TournamentRules,
  tables: readonly (readonly StandingsRow[])[],
  places: readonly Place[],
  options: StandingsOptions = {},
): Qualifiers {
  const perGroup = Math.max(0, ...places.map((p) => (p.type === 'group' ? p.position : 0)));
  const ranked = rankAcross(
    rules,
    tables.flatMap((table) => settledRow(table, perGroup) ?? []),
    options,
  );
  const wanted = places.filter((p) => p.type === 'next').length;
  const level: string[][] = [];
  for (const position of new Set(ranked.slice(0, wanted).map((row) => row.position))) {
    const sharing = ranked.filter((row) => row.position === position);
    if (sharing.length > 1) level.push(sharing.map((row) => row.teamId));
  }
  return {
    teams: places.map((place) =>
      place.type === 'group'
        ? (settledRow(tables[place.group] ?? [], place.position - 1)?.teamId ?? null)
        : // A group whose place isn't settled could still change who is best.
          tables.every((t) => t.length <= perGroup || settledRow(t, perGroup))
          ? (settledRow(ranked, place.rank - 1)?.teamId ?? null)
          : null,
    ),
    level,
  };
}

/** The row at this index, unless its place is shared. */
function settledRow(rows: readonly StandingsRow[], index: number): StandingsRow | null {
  const row = rows[index];
  if (!row || row.levelWithNext || rows[index - 1]?.levelWithNext) return null;
  return row;
}

/**
 * How high every team was placed (1 = highest): all the group winners first, best record first,
 * then the runners-up, … Teams nothing separates share a number.
 */
export function placedRank(
  rules: TournamentRules,
  tables: readonly (readonly StandingsRow[])[],
  options: StandingsOptions = {},
): Map<string, number> {
  const ranks = new Map<string, number>();
  const positions = [...new Set(tables.flat().map((row) => row.position))].sort((a, b) => a - b);
  for (const position of positions) {
    const before = ranks.size;
    const rows = tables.flat().filter((row) => row.position === position);
    for (const row of rankAcross(rules, rows, options))
      ranks.set(row.teamId, before + row.position);
  }
  return ranks;
}

/**
 * Spreads teams that went through over new groups: evenly, winners first, and keeping teams
 * from the same old group apart where there is room. `teams[i]` filled `places[i]`.
 */
export function spreadIntoGroups(
  teams: readonly { teamId: string; place: Place }[],
  groupCount: number,
): string[][] {
  if (groupCount < 1) throw new Error('There must be at least one group.');
  const groups: { teamId: string; place: Place }[][] = Array.from({ length: groupCount }, () => []);
  for (const team of teams) {
    const { place } = team;
    // Winners take turns; the runners-up start one group along, and so on.
    const start = place.type === 'group' ? place.group + place.position - 1 : 0;
    const smallest = Math.min(...groups.map((g) => g.length));
    const met = (g: number) =>
      groups[g]!.filter(
        (other) =>
          place.type === 'group' &&
          other.place.type === 'group' &&
          other.place.group === place.group,
      ).length;
    const [best] = groups
      .map((_, i) => (start + i) % groupCount)
      .filter((g) => groups[g]!.length === smallest)
      .sort((a, b) => met(a) - met(b));
    groups[best!]!.push(team);
  }
  return groups.map((group) => group.map((team) => team.teamId));
}

// ─── The knockout ────────────────────────────────────────────────────────────

/** Where a team in a knockout match comes from. */
export type PlaceSource =
  /** 1-based entry number: the first places go to the teams placed highest. */
  { type: 'entrant'; entrant: number } | { type: 'winner' | 'loser'; match: string };

export type KnockoutRound =
  | 'last16'
  | 'quarterFinal'
  | 'semiFinal'
  | 'thirdPlace'
  | 'final'
  | 'qualifier1'
  | 'eliminator'
  | 'qualifier2';

export interface KnockoutMatch {
  /** Stable within the stage, e.g. "SF1"; stored on the match. */
  key: string;
  round: KnockoutRound;
  /** 1-based within the round; `null` when it is the round's only match. */
  number: number | null;
  home: PlaceSource;
  away: PlaceSource;
}

const entrant = (n: number): PlaceSource => ({ type: 'entrant', entrant: n });
const winner = (match: string): PlaceSource => ({ type: 'winner', match });
const loser = (match: string): PlaceSource => ({ type: 'loser', match });

const PLAYOFFS: KnockoutMatch[] = [
  { key: 'Q1', round: 'qualifier1', number: null, home: entrant(1), away: entrant(2) },
  { key: 'E', round: 'eliminator', number: null, home: entrant(3), away: entrant(4) },
  { key: 'Q2', round: 'qualifier2', number: null, home: loser('Q1'), away: winner('E') },
  { key: 'F', round: 'final', number: null, home: winner('Q1'), away: winner('Q2') },
];

const ROUNDS: Record<number, { prefix: string; round: KnockoutRound }> = {
  16: { prefix: 'L', round: 'last16' },
  8: { prefix: 'QF', round: 'quarterFinal' },
  4: { prefix: 'SF', round: 'semiFinal' },
  2: { prefix: 'F', round: 'final' },
};

/**
 * The knockout's matches in playing order. In a bracket entrant 1 meets the last one, and 1 and
 * 2 can only meet in the final. When the teams aren't 2, 4, 8 or 16, the first entrants skip
 * the first round.
 */
export function knockoutMatches(
  teamCount: number,
  settings: Pick<KnockoutSettings, 'format' | 'thirdPlace'>,
): KnockoutMatch[] {
  if (settings.format === 'playoffs') {
    if (teamCount !== 4) throw new Error('Playoffs need exactly 4 teams.');
    return structuredClone(PLAYOFFS);
  }
  if (teamCount < 2 || teamCount > 16) throw new Error('A knockout takes 2 to 16 teams.');

  let order = [1];
  while (order.length < teamCount) {
    const size = order.length * 2;
    order = order.flatMap((n) => [n, size + 1 - n]);
  }
  let slots: (PlaceSource | null)[] = order.map((n) => (n <= teamCount ? entrant(n) : null));
  const matches: KnockoutMatch[] = [];
  while (slots.length > 1) {
    const { prefix, round } = ROUNDS[slots.length]!;
    const pairs = Array.from({ length: slots.length / 2 }, (_, i) => slots.slice(i * 2, i * 2 + 2));
    const played = pairs.filter(([a, b]) => a && b).length;
    if (round === 'final' && settings.thirdPlace && teamCount >= 4) {
      matches.push({
        key: '3P',
        round: 'thirdPlace',
        number: null,
        home: loser('SF1'),
        away: loser('SF2'),
      });
    }
    let number = 0;
    slots = pairs.map(([a, b]) => {
      if (!a || !b) return a ?? b ?? null;
      number += 1;
      const key = round === 'final' ? 'F' : `${prefix}${number}`;
      matches.push({ key, round, number: played === 1 ? null : number, home: a, away: b });
      return winner(key);
    });
  }
  return matches;
}

/**
 * The order the qualified places enter the knockout in: the order they came in, swapped where a
 * first match would be between two teams from the same group.
 */
export function knockoutEntrants(
  places: readonly Place[],
  matches: readonly KnockoutMatch[],
): Place[] {
  const entrants = [...places];
  const first = matches.flatMap(({ home, away }) =>
    home.type === 'entrant' && away.type === 'entrant' ? [[home.entrant, away.entrant]] : [],
  ) as [number, number][];
  const group = (n: number) => {
    const place = entrants[n - 1];
    return place?.type === 'group' ? place.group : null;
  };
  const clash = (a: number, b: number) => group(a) !== null && group(a) === group(b);
  for (const [a, b] of first) {
    if (!clash(a, b)) continue;
    const other = first.find(([c, d]) => c !== a && !clash(a, d) && !clash(c, b));
    if (!other) continue;
    const d = other[1];
    [entrants[b - 1], entrants[d - 1]] = [entrants[d - 1]!, entrants[b - 1]!];
  }
  return entrants;
}

export interface KnockoutOutcome {
  winner: string;
  loser: string;
  /** Decided on the field (or awarded), or because one team was placed higher. */
  by: 'result' | 'higherPlaced';
}

/**
 * Who goes on from a finished knockout match. A tie that stands, or no result, follows the
 * stage's settings. `null`: the organizer decides.
 */
export function knockoutOutcome(
  result: MatchResult,
  teams: Record<TeamSide, string>,
  settings: Pick<KnockoutSettings, 'ifTied' | 'ifNoResult'>,
  ranks: ReadonlyMap<string, number> = new Map(),
): KnockoutOutcome | null {
  if (result.kind === 'win') {
    const lost = result.winner === 'home' ? teams.away : teams.home;
    return { winner: teams[result.winner], loser: lost, by: 'result' };
  }
  const rule = result.kind === 'tie' ? settings.ifTied : settings.ifNoResult;
  if (rule !== 'higherPlaced') return null;
  const home = ranks.get(teams.home);
  const away = ranks.get(teams.away);
  if (home === undefined || away === undefined || home === away) return null;
  return home < away
    ? { winner: teams.home, loser: teams.away, by: 'higherPlaced' }
    : { winner: teams.away, loser: teams.home, by: 'higherPlaced' };
}

/** The team a place holds so far, or `null`. */
export function teamInPlace(
  source: PlaceSource,
  entrants: readonly (string | null)[],
  outcomes: ReadonlyMap<string, KnockoutOutcome | null>,
): string | null {
  if (source.type === 'entrant') return entrants[source.entrant - 1] ?? null;
  return outcomes.get(source.match)?.[source.type] ?? null;
}
