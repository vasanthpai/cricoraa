import {
  battingFirstNeed,
  chasingNeed,
  formatOvers,
  hypotheticalMatch,
  standings,
  standingsMatch,
  type BattingFirstNeed,
  type ChasingNeed,
  type MatchState,
  type NeedQuestion,
  type NrrInnings,
  type StandingsAim,
  type StandingsMatch,
  type StandingsRow,
} from '@cricoraa/engine';
import type { PlayingConditions, TeamSide, TournamentRules } from '@cricoraa/schema';
import type { SavedStage } from './structure';
import { carriedOver, type TableFixture } from './table';

/** What the calculator needs from a tournament (a part of `TournamentDetails`). */
export type CalcTournament = {
  rules: TournamentRules;
  draws: string[][];
  stages: (SavedStage & { conditions: PlayingConditions })[];
};
export type CalcFixture = TableFixture & { stage_id: string | null };

/** A league fixture still to be played, with everything the calculator needs to ask about it. */
export type FixtureContext = {
  fixture: CalcFixture;
  teamIds: string[];
  /** Results that count in the group so far. */
  played: StandingsMatch[];
  /** The group's other matches still to play, for "assume this result". */
  remaining: CalcFixture[];
  /** The table as it stands. */
  rows: StandingsRow[];
  /** Teams going through from the group; 0 when the table only decides the winner. */
  through: number;
  /** A first-innings score to assume: the group's average so far, or 7.5 an over. */
  score: number;
  rules: TournamentRules;
  draws: string[][];
  ballsPerOver: number;
  quotaBalls: number;
};

/** Who wins an assumed result. */
export type Assumed = Record<string, TeamSide>;

/**
 * The calculator's view of a league fixture, or `null` when it can't help: a knockout, a match
 * already started or decided, or a format with no overs limit (net run rate needs one).
 */
export function fixtureContext(
  t: CalcTournament,
  fixtures: readonly CalcFixture[],
  f: CalcFixture,
): FixtureContext | null {
  const stageIndex = t.stages.findIndex((s) => s.id === f.stage_id);
  const stage = t.stages[stageIndex];
  if (!stage || stage.kind !== 'league') return null;
  const group = stage.groups.find((g) => g.id === f.group_id);
  const overs = stage.conditions.oversPerInnings;
  if (!group || overs === null || f.state?.result) return null;
  const inGroup = fixtures.filter((x) => x.group_id === group.id && x.id !== f.id);
  const counted = [
    ...inGroup.filter((x) => x.state?.result),
    ...carriedOver(t, stageIndex, group.teamIds, fixtures).filter((x) => x.state?.result),
  ];
  const played = counted.map((x) =>
    standingsMatch(x.id, { home: x.home_team_id, away: x.away_team_id }, x.state!),
  );
  const firsts = counted.flatMap((x) => {
    const inn = x.state!.innings[0];
    return inn && inn.superOver === null ? [inn.runs] : [];
  });
  const typical =
    firsts.length > 0 ? firsts.reduce((a, b) => a + b, 0) / firsts.length : overs * 7.5;
  return {
    fixture: f,
    teamIds: group.teamIds,
    played,
    remaining: inGroup.filter((x) => !x.state?.result),
    rows: standings(t.rules, group.teamIds, played, { draws: t.draws }),
    through: stage.settings.through.perGroup,
    score: Math.max(1, Math.round(typical)),
    rules: t.rules,
    draws: t.draws,
    ballsPerOver: stage.conditions.ballsPerOver,
    quotaBalls: overs * stage.conditions.ballsPerOver,
  };
}

/**
 * What a team aims for by default: a place that goes through; otherwise the place above it (or
 * staying top).
 */
export function defaultAim(ctx: FixtureContext, teamId: string): StandingsAim {
  if (ctx.through > 0 && ctx.through < ctx.teamIds.length) return { place: ctx.through };
  const index = ctx.rows.findIndex((r) => r.teamId === teamId);
  return index <= 0 ? { place: 1 } : { above: ctx.rows[index - 1]!.teamId };
}

/** Every aim a team can pick: each place but last, and finishing above each other team. */
export function aimChoices(ctx: FixtureContext, teamId: string): StandingsAim[] {
  const places = ctx.teamIds.slice(1).map((_, i): StandingsAim => ({ place: i + 1 }));
  const above = ctx.rows
    .filter((r) => r.teamId !== teamId)
    .map((r): StandingsAim => ({ above: r.teamId }));
  return [...places, ...above];
}

export const aimKey = (aim: StandingsAim): string =>
  'above' in aim ? `above:${aim.above}` : `place:${aim.place}`;

export function aimFromKey(key: string): StandingsAim {
  const [kind, value = ''] = key.split(':');
  return kind === 'above' ? { above: value } : { place: Number(value) };
}

/** "finish top", "finish in the top 4", "finish above Eagles". */
export function aimText(aim: StandingsAim, teamName: (id: string) => string): string {
  if ('above' in aim) return `finish above ${teamName(aim.above)}`;
  return aim.place === 1 ? 'finish top' : `finish in the top ${aim.place}`;
}

/**
 * The calculator's question for one side. Assumed results of the group's other matches are
 * close wins (by one run, both innings in full), so they move net run rate as little as possible.
 */
export function needQuestion(
  ctx: FixtureContext,
  side: TeamSide,
  aim: StandingsAim,
  assumed: Assumed,
  score: number,
): NeedQuestion {
  const others = ctx.remaining.flatMap((x) => {
    const winner = assumed[x.id];
    if (!winner) return [];
    const q = {
      fixture: { id: x.id, teams: { home: x.home_team_id, away: x.away_team_id } },
      ballsPerOver: ctx.ballsPerOver,
      quotaBalls: ctx.quotaBalls,
    };
    return [hypotheticalMatch(q, winner, [score, ctx.quotaBalls], [score - 1, ctx.quotaBalls])];
  });
  return {
    rules: ctx.rules,
    teamIds: ctx.teamIds,
    matches: [...ctx.played, ...others],
    options: { draws: ctx.draws },
    fixture: {
      id: ctx.fixture.id,
      teams: { home: ctx.fixture.home_team_id, away: ctx.fixture.away_team_id },
    },
    side,
    aim,
    ballsPerOver: ctx.ballsPerOver,
    quotaBalls: ctx.quotaBalls,
  };
}

export type SideNeeds = { battingFirst: BattingFirstNeed; chasing: ChasingNeed };

/** Both ways to win: batting first and scoring `score`, or chasing after they score it. */
export function sideNeeds(q: NeedQuestion, score: number): SideNeeds {
  return {
    battingFirst: battingFirstNeed(q, score),
    chasing: chasingNeed(q, {
      runs: score,
      legalBalls: q.quotaBalls,
      allOut: false,
      quotaBalls: q.quotaBalls,
    }),
  };
}

/** "Win by at least 23 runs", for the side batting first. */
export function battingFirstText(need: BattingFirstNeed): string {
  if (need.kind === 'impossible') return 'Not possible, even with the biggest win';
  if (need.kind === 'anyWin') return 'Any win is enough';
  return `Win by at least ${need.runs} ${need.runs === 1 ? 'run' : 'runs'}`;
}

/** "Reach 151 in 16.2 overs or fewer", for the chasing side. */
export function chasingText(need: ChasingNeed, ballsPerOver: number): string {
  if (need.kind === 'impossible') return 'Not possible, even with the fastest chase';
  if (need.kind === 'anyWin') return `Any win is enough (reach ${need.target})`;
  return `Reach ${need.target} in ${formatOvers(need.balls, ballsPerOver)} overs or fewer`;
}

/**
 * At the innings break of a league match: what the chasing side needs to reach its aim, from the
 * real first innings. `null` when it doesn't apply, including when the umpires revised the overs
 * or target (the net run rate of a revised chase needs figures this doesn't model).
 */
export function chaseQuestion(
  ctx: FixtureContext,
  state: MatchState,
  aim: StandingsAim,
): { question: NeedQuestion; first: NrrInnings } | null {
  const [first, second] = state.innings;
  if (!first || first.closed === null || first.superOver !== null || state.result) return null;
  if (state.revisedOvers !== null || state.pendingTarget !== null) return null;
  if (second && (second.targetRevised || second.closed !== null)) return null;
  const chasing: TeamSide = first.battingSide === 'home' ? 'away' : 'home';
  return {
    question: needQuestion(ctx, chasing, aim, {}, first.runs),
    first: {
      runs: first.runs,
      legalBalls: first.legalBalls,
      allOut: first.closed === 'allOut',
      quotaBalls: first.ballsLimit ?? ctx.quotaBalls,
    },
  };
}
