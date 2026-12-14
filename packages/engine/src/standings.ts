import type { TeamSide, TieBreaker, TournamentRules } from '@cricoraa/schema';
import { netRunRate, nrrBalls, nrrOf, type NrrMatch } from './nrr';
import type { MatchResult, MatchState } from './types';

/** One tournament match, as the table needs it. */
export interface StandingsMatch {
  id: string;
  /** Team ids playing as home and away. */
  teams: Record<TeamSide, string>;
  /** `null` while the match hasn't been played or finished: it doesn't count yet. */
  result: MatchResult | null;
  /** Each side's NRR figures (`nrrOf`); `null` when the match doesn't count towards NRR. */
  nrr: Record<TeamSide, NrrMatch | null>;
  /** Fours and sixes hit by each side in the main innings (for the `boundaryCount` tie-breaker). */
  boundaries: Record<TeamSide, number>;
}

/** Why a team is above the next one when they are level on points. */
export interface TieBreak {
  by: TieBreaker;
  /** This team's value and the next team's (for `headToHead`: points between the tied teams). */
  value: number;
  nextValue: number;
}

export interface StandingsRow {
  teamId: string;
  /** 1-based. Teams still level after every tie-breaker share a position. */
  position: number;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  nrr: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
  boundaries: number;
  /** Level on points with the next team, and the tie-breaker that put this team above it. */
  aboveNext: TieBreak | null;
  /** Still level with the next team after every tie-breaker: the organizer must draw lots. */
  levelWithNext: boolean;
}

export interface StandingsOptions {
  /**
   * Draws of lots the organizer has made and recorded, each an order of team ids (first =
   * placed highest). Used by the `drawOfLots` tie-breaker; the engine never draws itself.
   */
  draws?: readonly (readonly string[])[];
}

/** A finished match from the replayed state, ready for `standings`. */
export function standingsMatch(
  id: string,
  teams: Record<TeamSide, string>,
  state: MatchState,
): StandingsMatch {
  const boundaries: Record<TeamSide, number> = { home: 0, away: 0 };
  for (const inn of state.innings) {
    if (inn.superOver !== null) continue;
    for (const b of Object.values(inn.batters)) boundaries[inn.battingSide] += b.fours + b.sixes;
  }
  return {
    id,
    teams,
    result: state.result,
    nrr: { home: nrrOf(state, 'home'), away: nrrOf(state, 'away') },
    boundaries,
  };
}

/** Points a side earns from one result. */
function pointsFor(rules: TournamentRules, result: MatchResult, side: TeamSide): number {
  const p = rules.points;
  if (result.kind === 'noResult') return p.noResult;
  if (result.kind === 'tie') return p.tie;
  const won = result.winner === side;
  if (result.margin.type === 'awarded') return won ? p.awardedWin : p.awardedLoss;
  return won ? p.win : p.loss;
}

/**
 * The points table. Points rank first; teams level on points are separated by the rules'
 * tie-breakers in order. Each tie-breaker splits a level group into smaller groups, and each
 * smaller group goes on to the next tie-breaker. Every place decided this way says why.
 */
export function standings(
  rules: TournamentRules,
  teamIds: readonly string[],
  matches: readonly StandingsMatch[],
  options: StandingsOptions = {},
): StandingsRow[] {
  const rows = new Map<string, StandingsRow>();
  const nrrMatches = new Map<string, NrrMatch[]>();
  for (const teamId of teamIds) {
    rows.set(teamId, {
      teamId,
      position: 0,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      noResult: 0,
      points: 0,
      nrr: 0,
      runsFor: 0,
      ballsFor: 0,
      runsAgainst: 0,
      ballsAgainst: 0,
      boundaries: 0,
      aboveNext: null,
      levelWithNext: false,
    });
    nrrMatches.set(teamId, []);
  }

  const counted = matches.filter((m) => m.result !== null);
  for (const m of counted) {
    const result = m.result!;
    for (const side of ['home', 'away'] as const) {
      const row = rows.get(m.teams[side]);
      if (!row) continue;
      row.played += 1;
      row.points += pointsFor(rules, result, side);
      if (result.kind === 'noResult') row.noResult += 1;
      else if (result.kind === 'tie') row.tied += 1;
      else if (result.winner === side) row.won += 1;
      else row.lost += 1;
      row.boundaries += m.boundaries[side];
      const nrr = m.nrr[side];
      if (nrr) {
        nrrMatches.get(row.teamId)!.push(nrr);
        row.runsFor += nrr.batting.runs;
        row.ballsFor += nrrBalls(nrr.batting);
        row.runsAgainst += nrr.bowling.runs;
        row.ballsAgainst += nrrBalls(nrr.bowling);
      }
    }
  }
  for (const row of rows.values()) row.nrr = netRunRate(nrrMatches.get(row.teamId)!);

  const value = (breaker: TieBreaker, group: readonly string[]): Map<string, number> | null => {
    const values = new Map<string, number>();
    switch (breaker) {
      case 'wins':
      case 'nrr':
      case 'boundaryCount': {
        const key = breaker === 'wins' ? 'won' : breaker === 'nrr' ? 'nrr' : 'boundaries';
        for (const id of group) values.set(id, rows.get(id)![key]);
        return values;
      }
      case 'headToHead': {
        // A mini-table of the matches between the level teams only.
        const inGroup = new Set(group);
        for (const id of group) values.set(id, 0);
        for (const m of counted) {
          if (!inGroup.has(m.teams.home) || !inGroup.has(m.teams.away)) continue;
          for (const side of ['home', 'away'] as const) {
            const id = m.teams[side];
            values.set(id, values.get(id)! + pointsFor(rules, m.result!, side));
          }
        }
        return values;
      }
      case 'drawOfLots':
        return drawValues(group, options);
    }
  };

  const ordered: string[] = [];
  const byPoints = [...teamIds].sort((a, b) => rows.get(b)!.points - rows.get(a)!.points);
  for (const group of splitBy(byPoints, (id) => rows.get(id)!.points)) {
    ordered.push(...rank(group, rules.tieBreakers, value, rows));
  }

  return positioned(ordered.map((id) => rows.get(id)!));
}

/**
 * Ranks teams from different groups, such as the third-placed ones. They haven't met, so
 * head-to-head is left out. Points, wins and boundaries count per match, so a team from a
 * bigger group gains nothing from playing more. Returns copies with the new positions.
 */
export function rankAcross(
  rules: TournamentRules,
  rows: readonly StandingsRow[],
  options: StandingsOptions = {},
): StandingsRow[] {
  const copies = new Map(
    rows.map((row) => [row.teamId, { ...row, aboveNext: null, levelWithNext: false }]),
  );
  const perMatch = (id: string, key: 'points' | 'won' | 'boundaries') => {
    const row = copies.get(id)!;
    return row.played === 0 ? 0 : row[key] / row.played;
  };
  const value = (breaker: TieBreaker, group: readonly string[]): Map<string, number> | null => {
    if (breaker === 'headToHead') return null;
    if (breaker === 'drawOfLots') return drawValues(group, options);
    return new Map(
      group.map((id) => [
        id,
        breaker === 'nrr'
          ? copies.get(id)!.nrr
          : perMatch(id, breaker === 'wins' ? 'won' : 'boundaries'),
      ]),
    );
  };
  const points = (id: string) => perMatch(id, 'points');
  const ordered: string[] = [];
  const byPoints = [...copies.keys()].sort((a, b) => points(b) - points(a));
  for (const group of splitBy(byPoints, points)) {
    ordered.push(...rank(group, rules.tieBreakers, value, copies));
  }
  return positioned(ordered.map((id) => copies.get(id)!));
}

/** Numbers the rows; teams still level share a position. */
function positioned(table: StandingsRow[]): StandingsRow[] {
  table.forEach((row, i) => {
    const prev = table[i - 1];
    row.position = prev?.levelWithNext ? prev.position : i + 1;
  });
  return table;
}

/** The recorded draw of lots between these teams as values (higher = drawn earlier). */
function drawValues(
  group: readonly string[],
  options: StandingsOptions,
): Map<string, number> | null {
  const draw = options.draws?.find((d) => group.every((id) => d.includes(id)));
  return draw ? new Map(group.map((id) => [id, -draw.indexOf(id)])) : null;
}

/** Order a group level on points, recording why each place was decided. */
function rank(
  group: readonly string[],
  breakers: readonly TieBreaker[],
  value: (breaker: TieBreaker, group: readonly string[]) => Map<string, number> | null,
  rows: Map<string, StandingsRow>,
): string[] {
  if (group.length <= 1) return [...group];
  for (const [k, breaker] of breakers.entries()) {
    const values = value(breaker, group);
    if (!values) continue;
    const sorted = [...group].sort((a, b) => values.get(b)! - values.get(a)!);
    const parts = splitBy(sorted, (id) => values.get(id)!);
    if (parts.length === 1) continue;
    const ordered: string[] = [];
    for (const part of parts) {
      const sub = rank(part, breakers.slice(k + 1), value, rows);
      const last = ordered.at(-1);
      if (last !== undefined) {
        rows.get(last)!.aboveNext = {
          by: breaker,
          value: values.get(last)!,
          nextValue: values.get(sub[0]!)!,
        };
      }
      ordered.push(...sub);
    }
    return ordered;
  }
  // Nothing separates them: they share a place until the organizer draws lots.
  for (const id of group.slice(0, -1)) rows.get(id)!.levelWithNext = true;
  return [...group];
}

/** Split an already sorted list into runs of equal value (NRR compared to 1e-9). */
function splitBy(sorted: readonly string[], valueOf: (id: string) => number): string[][] {
  const parts: string[][] = [];
  let previous: number | null = null;
  for (const id of sorted) {
    const v = valueOf(id);
    if (previous !== null && Math.abs(v - previous) < 1e-9) parts.at(-1)!.push(id);
    else parts.push([id]);
    previous = v;
  }
  return parts;
}
