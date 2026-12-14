import {
  formatNrr,
  standings,
  standingsMatch,
  type MatchState,
  type Qualifiers,
  type StandingsRow,
  type TieBreak,
} from '@cricoraa/engine';
import type { AwardReason, MatchEvent, TeamSide, TournamentRules } from '@cricoraa/schema';

/** What the table needs from a tournament (a part of `TournamentDetails`). */
export type TableTournament = {
  status: string;
  rules: TournamentRules;
  draws: string[][];
  stages: {
    id: string;
    name: string;
    settings?: object;
    groups: { id: string; name: string; teamIds: string[] }[];
  }[];
};

/** What the table needs from a fixture: its teams, its group and the match state so far. */
export type TableFixture = {
  id: string;
  home_team_id: string;
  away_team_id: string;
  group_id: string | null;
  state: MatchState | null;
};

export type GroupTable = {
  groupId: string;
  name: string;
  stageId: string;
  stageName: string;
  rows: StandingsRow[];
  played: number;
  remaining: number;
  /** The stage whose results count here too, or `null`. */
  carriedFrom: string | null;
  /** Teams still level once the group is over: the organizer must draw lots between them. */
  needsDraw: string[][];
};

/**
 * One points table per group, stage by stage, computed from the match snapshots (never stored,
 * ADR 0016). A later stage has tables once it has teams.
 */
export function groupTables(t: TableTournament, fixtures: readonly TableFixture[]): GroupTable[] {
  const groups = t.stages
    .map((stage, index) => ({ stage, index }))
    .filter(({ stage, index }) => index === 0 || stage.groups.some((g) => g.teamIds.length > 0))
    .flatMap(({ stage, index }) => stage.groups.map((group) => ({ ...group, stage, index })));
  return groups.map((group) => {
    const matches = fixtures.filter((f) => f.group_id === group.id);
    const finished = matches.filter((f) => f.state?.result);
    const carried = carriedOver(t, group.index, group.teamIds, fixtures).filter(
      (f) => f.state?.result,
    );
    const counted = [...finished, ...carried];
    const rows = standings(
      t.rules,
      group.teamIds,
      counted.map((f) =>
        standingsMatch(f.id, { home: f.home_team_id, away: f.away_team_id }, f.state!),
      ),
      { draws: t.draws },
    );
    const over = finished.length > 0 && finished.length === matches.length;
    return {
      groupId: group.id,
      name: group.name,
      stageId: group.stage.id,
      stageName: group.stage.name,
      rows,
      played: finished.length,
      remaining: matches.length - finished.length,
      carriedFrom: carried.length > 0 ? t.stages[group.index - 1]!.name : null,
      needsDraw: over && t.rules.tieBreakers.includes('drawOfLots') ? levelGroups(rows) : [],
    };
  });
}

/**
 * Earlier matches that count in this stage too: those between teams of one group, when the stage
 * carries results over (and, if that one did as well, from the stage before it).
 */
export function carriedOver<F extends TableFixture>(
  t: Pick<TableTournament, 'stages'>,
  stageIndex: number,
  teamIds: readonly string[],
  fixtures: readonly F[],
): F[] {
  const carried: F[] = [];
  for (let i = stageIndex; i > 0; i--) {
    const { settings } = t.stages[i]!;
    if (!settings || !('carryOver' in settings) || settings.carryOver !== true) break;
    const groupIds = new Set(t.stages[i - 1]!.groups.map((g) => g.id));
    carried.push(
      ...fixtures.filter(
        (f) =>
          f.group_id !== null &&
          groupIds.has(f.group_id) &&
          teamIds.includes(f.home_team_id) &&
          teamIds.includes(f.away_team_id),
      ),
    );
  }
  return carried;
}

/** Runs of teams that share a place. Teams that haven't played are level on nothing. */
function levelGroups(rows: readonly StandingsRow[]): string[][] {
  const groups = new Map<number, string[]>();
  for (const row of rows) {
    if (row.played === 0) continue;
    groups.set(row.position, [...(groups.get(row.position) ?? []), row.teamId]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * Teams level where it matters for going through: while a place is open, every draw of lots that
 * could fill it, within a group of the stage before or between groups.
 */
export function levelTeams(
  previousStageId: string,
  tables: readonly GroupTable[],
  through: Qualifiers,
): string[][] {
  if (through.teams.every((id) => id !== null)) return [];
  return [
    ...tables.filter((table) => table.stageId === previousStageId).flatMap((x) => x.needsDraw),
    ...through.level,
  ];
}

/** The recorded draws with this one added, in place of an earlier draw between the same teams. */
export function recordDraw(draws: readonly string[][], order: string[]): string[][] {
  return [...withoutDraw(draws, order), order];
}

export function withoutDraw(draws: readonly string[][], teams: readonly string[]): string[][] {
  return draws.filter((d) => !(d.length === teams.length && d.every((id) => teams.includes(id))));
}

/** "Level on points, ahead on net run rate (+0.412 v +0.118)": why a team is above the next. */
export function tieBreakText(tie: TieBreak, team: string, next: string): string {
  const level = `${team} and ${next} are level on points. ${team} are ahead`;
  const v = (a: string | number, b: string | number) => `(${a} v ${b}).`;
  switch (tie.by) {
    case 'wins':
      return `${level} on wins ${v(tie.value, tie.nextValue)}`;
    case 'nrr': {
      const [a, b] = [formatNrr(tie.value), formatNrr(tie.nextValue)];
      if (a !== b) return `${level} on net run rate ${v(a, b)}`;
      const longer = (n: number) => `${n < 0 ? '' : '+'}${n.toFixed(5)}`;
      return `${level} on net run rate ${v(longer(tie.value), longer(tie.nextValue))}`;
    }
    case 'headToHead':
      return `${level} on points in the matches between the level teams ${v(tie.value, tie.nextValue)}`;
    case 'boundaryCount':
      return `${level} on fours and sixes ${v(tie.value, tie.nextValue)}`;
    case 'drawOfLots':
      return `${level} by a draw of lots.`;
  }
}

// ─── Results without play ────────────────────────────────────────────────────

export type OffFieldKind = AwardReason | 'abandoned';

/** The event for a result recorded without a ball, or `null` while the winner isn't picked. */
export function resultEvent(r: { kind: OffFieldKind; winner?: TeamSide }): MatchEvent | null {
  if (r.kind === 'abandoned') return { type: 'inningsEnd', reason: 'abandoned' };
  return r.winner ? { type: 'matchAwarded', winner: r.winner, reason: r.kind } : null;
}

/** A result recorded before any innings began: the organizer can take it back here. */
export function offFieldResult(state: MatchState | null): boolean {
  return !!state?.result && state.innings.length === 0;
}
