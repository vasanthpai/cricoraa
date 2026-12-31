import type {
  ImpactWeights,
  MatchEvent,
  PlayingConditions,
  TeamSide,
  TournamentRules,
} from '@cricoraa/schema';
import { applyEvent, createMatch } from './apply-event';
import { replay, resolveEvents } from './replay';
import { fail, ok, type EngineResult, type InningsState, type MatchState } from './types';

/** One match of a tournament, as the stats need it: replayed here from its events. */
export interface StatsMatch {
  id: string;
  /** Team ids playing as home and away. */
  teams: Record<TeamSide, string>;
  conditions: PlayingConditions;
  events: readonly MatchEvent[];
  /** Each side's wicketkeeper, when known, for the keeper's catches. */
  keepers?: Partial<Record<TeamSide, string>>;
}

export interface BattingFigures {
  innings: number;
  /** Not out, retired hurt or retired not out (retired out counts as out). */
  notOuts: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  highest: { runs: number; notOut: boolean } | null;
  /** Innings of 50 to 99; a hundred counts in `hundreds` only. */
  fifties: number;
  hundreds: number;
  /** Out for nought. */
  ducks: number;
  /** Fewest balls taken to reach 50. */
  fastestFifty: number | null;
}

export interface BowlingFigures {
  innings: number;
  legalBalls: number;
  /** Charged to the bowler: not byes, leg byes or penalties. */
  runs: number;
  wickets: number;
  /** Complete overs by one bowler with nothing charged to them. */
  maidens: number;
  /** Legal balls with nothing charged to the bowler (a wicket ball can be one). */
  dotBalls: number;
  wides: number;
  noBalls: number;
  best: { wickets: number; runs: number } | null;
  /** Innings of 3 or 4 wickets; five or more count in `fiveWickets` only. */
  threeWickets: number;
  fiveWickets: number;
  /**
   * Wickets credited to the bowler with three of their deliveries in a row in one innings, across
   * their overs. A wide or no-ball without a wicket doesn't break the run; a legal ball without
   * one does (a run out included). Four in a row is still one.
   */
  hatTricks: number;
}

export interface FieldingFigures {
  catches: number;
  runOuts: number;
  stumpings: number;
  /** Catches taken as the side's wicketkeeper (also in `catches`). */
  keeperCatches: number;
}

export interface PlayerStats {
  playerId: string;
  /** The team the player last played for. */
  teamId: string;
  /** Matches in which the player batted, bowled or took part in a dismissal. */
  matches: number;
  batting: BattingFigures;
  bowling: BowlingFigures;
  fielding: FieldingFigures;
  /** Impact score (`TournamentRules.awards.impact`), added up over the matches. */
  impact: number;
}

export interface TeamTotal {
  matchId: string;
  teamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
}

export interface TournamentRecords {
  highestTotal: TeamTotal | null;
  /** Completed innings only: all out or the overs used up. */
  lowestTotal: TeamTotal | null;
  biggestWinByRuns: { matchId: string; teamId: string; runs: number } | null;
  biggestWinByWickets: {
    matchId: string;
    teamId: string;
    wickets: number;
    ballsRemaining: number | null;
  } | null;
  highestScore: {
    matchId: string;
    playerId: string;
    runs: number;
    balls: number;
    notOut: boolean;
  } | null;
  /** At least one wicket. */
  bestBowling: { matchId: string; playerId: string; wickets: number; runs: number } | null;
  highestPartnership: {
    matchId: string;
    teamId: string;
    runs: number;
    balls: number;
    batters: [string, string];
  } | null;
  fastestFifty: { matchId: string; playerId: string; balls: number } | null;
  mostSixesInInnings: { matchId: string; playerId: string; sixes: number } | null;
}

export interface MatchStats {
  /** Everyone who took part, highest impact first (the player of the match suggestion). */
  players: PlayerStats[];
  records: TournamentRecords;
}

const emptyBatting = (): BattingFigures => ({
  innings: 0,
  notOuts: 0,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  highest: null,
  fifties: 0,
  hundreds: 0,
  ducks: 0,
  fastestFifty: null,
});
const emptyBowling = (): BowlingFigures => ({
  innings: 0,
  legalBalls: 0,
  runs: 0,
  wickets: 0,
  maidens: 0,
  dotBalls: 0,
  wides: 0,
  noBalls: 0,
  best: null,
  threeWickets: 0,
  fiveWickets: 0,
  hatTricks: 0,
});
const emptyFielding = (): FieldingFigures => ({
  catches: 0,
  runOuts: 0,
  stumpings: 0,
  keeperCatches: 0,
});
const emptyRecords = (): TournamentRecords => ({
  highestTotal: null,
  lowestTotal: null,
  biggestWinByRuns: null,
  biggestWinByWickets: null,
  highestScore: null,
  bestBowling: null,
  highestPartnership: null,
  fastestFifty: null,
  mostSixesInInnings: null,
});

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/** Keeps `current` unless `candidate` is strictly better, so the earlier of equals stands. */
function better<T>(current: T | null, candidate: T, isBetter: (a: T, b: T) => boolean): T {
  return current === null || isBetter(candidate, current) ? candidate : current;
}

const betterScore = (a: { runs: number; notOut: boolean }, b: { runs: number; notOut: boolean }) =>
  a.runs > b.runs || (a.runs === b.runs && a.notOut && !b.notOut);
const betterFigures = (
  a: { wickets: number; runs: number },
  b: { wickets: number; runs: number },
) => a.wickets > b.wickets || (a.wickets === b.wickets && a.runs < b.runs);

/** What the replay alone can tell: figures that need ball-by-ball, not the final scorecard. */
interface BallByBall {
  dotBalls: Map<string, number>;
  maidens: Map<string, number>;
  hatTricks: Map<string, number>;
  /** Balls each batter took to reach 50, per innings index. */
  fifties: Map<string, number>[];
  /** Best partnership per innings index. */
  partnerships: ({ runs: number; balls: number; batters: [string, string] } | null)[];
}

function replayBallByBall(m: StatsMatch): EngineResult<{ state: MatchState; balls: BallByBall }> {
  const resolved = resolveEvents(m.events);
  if (!resolved.ok) return fail('statsReplay', `Match ${m.id}: ${resolved.error.message}`);
  const bpo = m.conditions.ballsPerOver;
  const balls: BallByBall = {
    dotBalls: new Map(),
    maidens: new Map(),
    hatTricks: new Map(),
    fifties: [],
    partnerships: [],
  };
  const add = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);
  const overs: ({ bowlerId: string; runs: number; legal: number } | null)[] = [];
  // Wickets in a row for each bowler, per innings.
  const streaks: Map<string, number>[] = [];
  const current: ({
    key: string;
    runs: number;
    balls: number;
    batters: [string, string];
  } | null)[] = [];

  let state = createMatch(m.conditions);
  for (const event of resolved.value) {
    const before = state;
    const applied = applyEvent(state, event);
    if (!applied.ok) return fail('statsReplay', `Match ${m.id}: ${applied.error.message}`);
    state = applied.value;
    if (event.type !== 'ball') continue;
    const index = before.innings.length - 1;
    const was = before.innings[index];
    const now = state.innings[index];
    if (!was || !now || was.superOver !== null) continue;
    const legal = now.legalBalls - was.legalBalls;

    const bowlerId = was.bowlerId;
    if (bowlerId) {
      const conceded = now.bowlers[bowlerId]!.runs - (was.bowlers[bowlerId]?.runs ?? 0);
      if (legal === 1 && conceded === 0) add(balls.dotBalls, bowlerId);
      const streak = (streaks[index] ??= new Map());
      const credited = now.bowlers[bowlerId]!.wickets > (was.bowlers[bowlerId]?.wickets ?? 0);
      if (credited) {
        const run = (streak.get(bowlerId) ?? 0) + 1;
        streak.set(bowlerId, run);
        if (run === 3) add(balls.hatTricks, bowlerId);
      } else if (legal === 1) streak.set(bowlerId, 0);
      // A maiden is a whole over by one bowler: a change mid-over starts afresh.
      let over = overs[index];
      if (!over || over.bowlerId !== bowlerId) over = { bowlerId, runs: 0, legal: 0 };
      over.runs += conceded;
      over.legal += legal;
      overs[index] = over;
      if (legal === 1 && now.legalBalls % bpo === 0) {
        if (over.legal === bpo && over.runs === 0) add(balls.maidens, bowlerId);
        overs[index] = null;
      }
    }

    const striker = was.strikerId;
    if (striker && (was.batters[striker]?.runs ?? 0) < 50 && now.batters[striker]!.runs >= 50) {
      (balls.fifties[index] ??= new Map()).set(striker, now.batters[striker]!.balls);
    }

    if (was.strikerId && was.nonStrikerId) {
      const batters = [was.strikerId, was.nonStrikerId].sort() as [string, string];
      const key = batters.join('|');
      let stand = current[index];
      if (!stand || stand.key !== key) stand = { key, runs: 0, balls: 0, batters };
      stand.runs += now.runs - was.runs;
      stand.balls += legal;
      current[index] = stand;
      const best = balls.partnerships[index] ?? null;
      if (!best || stand.runs > best.runs) {
        balls.partnerships[index] = { runs: stand.runs, balls: stand.balls, batters };
      } else if (best.batters.join('|') === key && stand.runs === best.runs) {
        best.balls = stand.balls;
      }
    }
  }
  return ok({ state, balls });
}

/** Completed: bowled out or the overs used up (not a chase won, declared or abandoned). */
const completed = (inn: InningsState) => inn.closed === 'allOut' || inn.closed === 'oversComplete';

/** Every player's figures and impact in one match, and the match's records. */
export function matchStats(m: StatsMatch, weights: ImpactWeights): EngineResult<MatchStats> {
  const replayed = replayBallByBall(m);
  if (!replayed.ok) return replayed;
  const { state, balls } = replayed.value;
  const players = new Map<string, PlayerStats>();
  const playerOf = (id: string, side: TeamSide): PlayerStats => {
    let p = players.get(id);
    if (!p) {
      p = {
        playerId: id,
        teamId: m.teams[side],
        matches: 1,
        batting: emptyBatting(),
        bowling: emptyBowling(),
        fielding: emptyFielding(),
        impact: 0,
      };
      players.set(id, p);
    }
    return p;
  };
  const records = emptyRecords();
  const main = state.innings
    .map((inn, index) => ({ inn, index }))
    .filter(({ inn }) => inn.superOver === null);

  for (const { inn, index } of main) {
    const batting = inn.battingSide;
    const fielding = other(batting);
    const total: TeamTotal = {
      matchId: m.id,
      teamId: m.teams[batting],
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
    };
    records.highestTotal = better(records.highestTotal, total, (a, b) => a.runs > b.runs);
    if (completed(inn))
      records.lowestTotal = better(records.lowestTotal, total, (a, b) => a.runs < b.runs);
    const stand = balls.partnerships[index];
    if (stand) {
      records.highestPartnership = better(
        records.highestPartnership,
        { matchId: m.id, teamId: m.teams[batting], ...stand },
        (a, b) => a.runs > b.runs,
      );
    }

    for (const id of inn.battingOrder) {
      const b = inn.batters[id];
      if (!b) continue;
      const p = playerOf(id, batting).batting;
      const out = b.status === 'out' || b.status === 'retiredOut';
      p.innings += 1;
      if (!out) p.notOuts += 1;
      p.runs += b.runs;
      p.balls += b.balls;
      p.fours += b.fours;
      p.sixes += b.sixes;
      const score = { runs: b.runs, notOut: !out };
      p.highest = better(p.highest, score, betterScore);
      if (b.runs >= 100) p.hundreds += 1;
      else if (b.runs >= 50) p.fifties += 1;
      if (out && b.runs === 0) p.ducks += 1;
      const fifty = balls.fifties[index]?.get(id);
      if (fifty !== undefined) {
        p.fastestFifty = Math.min(p.fastestFifty ?? fifty, fifty);
        records.fastestFifty = better(
          records.fastestFifty,
          { matchId: m.id, playerId: id, balls: fifty },
          (x, y) => x.balls < y.balls,
        );
      }
      records.highestScore = better(
        records.highestScore,
        { matchId: m.id, playerId: id, runs: b.runs, balls: b.balls, notOut: !out },
        (x, y) => x.runs > y.runs || (x.runs === y.runs && x.balls < y.balls),
      );
      if (b.sixes > 0) {
        records.mostSixesInInnings = better(
          records.mostSixesInInnings,
          { matchId: m.id, playerId: id, sixes: b.sixes },
          (x, y) => x.sixes > y.sixes,
        );
      }

      const d = b.dismissal;
      if (out && d?.fielderId) {
        const f = playerOf(d.fielderId, fielding).fielding;
        if (d.kind === 'caught') {
          f.catches += 1;
          if (m.keepers?.[fielding] === d.fielderId) f.keeperCatches += 1;
        } else if (d.kind === 'stumped') f.stumpings += 1;
        else if (d.kind === 'runOut') f.runOuts += 1;
      }
    }

    for (const [id, bw] of Object.entries(inn.bowlers)) {
      const p = playerOf(id, fielding).bowling;
      p.innings += 1;
      p.legalBalls += bw.legalBalls;
      p.runs += bw.runs;
      p.wickets += bw.wickets;
      p.wides += bw.wides;
      p.noBalls += bw.noBalls;
      const figures = { wickets: bw.wickets, runs: bw.runs };
      p.best = better(p.best, figures, betterFigures);
      if (bw.wickets >= 5) p.fiveWickets += 1;
      else if (bw.wickets >= 3) p.threeWickets += 1;
      if (bw.wickets > 0) {
        records.bestBowling = better(
          records.bestBowling,
          { matchId: m.id, playerId: id, ...figures },
          betterFigures,
        );
      }
    }
  }
  for (const [id, count] of balls.dotBalls) players.get(id)!.bowling.dotBalls += count;
  for (const [id, count] of balls.maidens) players.get(id)!.bowling.maidens += count;
  for (const [id, count] of balls.hatTricks) players.get(id)!.bowling.hatTricks += count;

  const result = state.result;
  if (result?.kind === 'win') {
    const teamId = m.teams[result.winner];
    const margin = result.margin;
    if (margin.type === 'runs') {
      records.biggestWinByRuns = { matchId: m.id, teamId, runs: margin.runs };
    } else if (margin.type === 'wickets') {
      records.biggestWinByWickets = {
        matchId: m.id,
        teamId,
        wickets: margin.wickets,
        ballsRemaining: margin.ballsRemaining,
      };
    }
  }

  // The match's own run rate: scoring and economy are judged against it.
  const runs = main.reduce((sum, { inn }) => sum + inn.runs, 0);
  const legalBalls = main.reduce((sum, { inn }) => sum + inn.legalBalls, 0);
  const perBall = legalBalls === 0 ? 0 : runs / legalBalls;
  for (const p of players.values()) p.impact = impactOf(p, weights, perBall);

  return ok({
    players: [...players.values()].sort((a, b) => b.impact - a.impact),
    records,
  });
}

/** One match's impact score from the player's figures in it. */
function impactOf(p: PlayerStats, w: ImpactWeights, perBall: number): number {
  const bat = p.batting;
  const bowl = p.bowling;
  const field = p.fielding;
  let score =
    bat.runs * w.run +
    bat.fours * w.four +
    bat.sixes * w.six +
    bat.hundreds * w.hundred +
    bat.fifties * w.fifty;
  if (bat.innings > 0) score += (bat.runs - bat.balls * perBall) * w.fastScoring;
  score +=
    bowl.wickets * w.wicket +
    bowl.dotBalls * w.dotBall +
    bowl.maidens * w.maiden +
    bowl.fiveWickets * w.fiveWickets +
    bowl.threeWickets * w.threeWickets;
  if (bowl.innings > 0) score += (bowl.legalBalls * perBall - bowl.runs) * w.runsSaved;
  score += field.catches * w.catch + field.runOuts * w.runOut + field.stumpings * w.stumping;
  return score;
}

/** A player in the player of the match suggestion (ADR 0032). */
export interface PlayerOfMatchCandidate extends PlayerStats {
  /** Played for the side that won. */
  winner: boolean;
  /** The impact, plus `weights.win` for the winning side: the suggestion's order. */
  score: number;
}

/**
 * Everyone who took part, best first, for the player of the match: the first is the
 * suggestion. A tie or no result gives no one the win bonus.
 */
export function suggestPlayerOfMatch(
  m: StatsMatch,
  weights: ImpactWeights,
): EngineResult<PlayerOfMatchCandidate[]> {
  const stats = matchStats(m, weights);
  if (!stats.ok) return stats;
  const state = replay(m.conditions, m.events);
  if (!state.ok) return state;
  const result = state.value.result;
  const winningTeam = result?.kind === 'win' ? m.teams[result.winner] : null;
  return ok(
    stats.value.players
      .map((p) => {
        const winner = p.teamId === winningTeam;
        return { ...p, winner, score: p.impact + (winner ? weights.win : 0) };
      })
      .sort((a, b) => b.score - a.score),
  );
}

/** Every player's figures across the tournament, and its records. Computed, never stored. */
export function tournamentStats(
  matches: readonly StatsMatch[],
  weights: ImpactWeights,
): EngineResult<MatchStats> {
  const players = new Map<string, PlayerStats>();
  let records = emptyRecords();
  for (const m of matches) {
    const r = matchStats(m, weights);
    if (!r.ok) return r;
    for (const p of r.value.players) {
      const held = players.get(p.playerId);
      players.set(p.playerId, held ? combine(held, p) : p);
    }
    records = combineRecords(records, r.value.records);
  }
  return ok({
    players: [...players.values()].sort((a, b) => b.impact - a.impact),
    records,
  });
}

export interface CareerStats {
  /** Every match added up; `null` before the player's first match. */
  career: PlayerStats | null;
  /** The player's own figures in each match they took part in, in the order given. */
  matches: { matchId: string; figures: PlayerStats }[];
}

/**
 * One person's figures across matches (player pages, #74). `playerIds` are the records of one
 * person: the record on the page and any other record linked to the same account. Figures are
 * credited to the first id.
 */
export function careerStats(
  matches: readonly StatsMatch[],
  playerIds: readonly string[],
  weights: ImpactWeights,
): EngineResult<CareerStats> {
  const ids = new Set(playerIds);
  const playerId = playerIds[0] ?? '';
  let career: PlayerStats | null = null;
  const played: CareerStats['matches'] = [];
  for (const m of matches) {
    const r = matchStats(m, weights);
    if (!r.ok) return r;
    let figures: PlayerStats | null = null;
    for (const p of r.value.players) {
      if (!ids.has(p.playerId)) continue;
      figures = figures ? combine(figures, p) : p;
    }
    if (!figures) continue;
    figures = { ...figures, playerId };
    played.push({ matchId: m.id, figures });
    career = career ? combine(career, figures) : figures;
  }
  return ok({ career, matches: played });
}

/**
 * Two sets of one player's figures added up, as a career adds its matches: the best score and
 * best figures are the better of the two, and the team is the later one's. Player cards use it
 * for a season.
 */
export const addPlayerStats = (a: PlayerStats, b: PlayerStats): PlayerStats => combine(a, b);

function combine(a: PlayerStats, b: PlayerStats): PlayerStats {
  const sum = <T extends object>(x: T, y: T, skip: (keyof T)[]): T => {
    const out = { ...x };
    for (const key of Object.keys(x) as (keyof T)[]) {
      if (!skip.includes(key)) (out[key] as number) = (x[key] as number) + (y[key] as number);
    }
    return out;
  };
  const fifty = [a.batting.fastestFifty, b.batting.fastestFifty].filter((x) => x !== null);
  return {
    playerId: a.playerId,
    teamId: b.teamId,
    matches: a.matches + b.matches,
    batting: {
      ...sum(a.batting, b.batting, ['highest', 'fastestFifty']),
      highest: b.batting.highest
        ? better(a.batting.highest, b.batting.highest, betterScore)
        : a.batting.highest,
      fastestFifty: fifty.length > 0 ? Math.min(...fifty) : null,
    },
    bowling: {
      ...sum(a.bowling, b.bowling, ['best']),
      best: b.bowling.best ? better(a.bowling.best, b.bowling.best, betterFigures) : a.bowling.best,
    },
    fielding: sum(a.fielding, b.fielding, []),
    impact: a.impact + b.impact,
  };
}

function combineRecords(a: TournamentRecords, b: TournamentRecords): TournamentRecords {
  const pick = <T>(x: T | null, y: T | null, isBetter: (p: T, q: T) => boolean): T | null =>
    y === null ? x : better(x, y, isBetter);
  return {
    highestTotal: pick(a.highestTotal, b.highestTotal, (x, y) => x.runs > y.runs),
    lowestTotal: pick(a.lowestTotal, b.lowestTotal, (x, y) => x.runs < y.runs),
    biggestWinByRuns: pick(a.biggestWinByRuns, b.biggestWinByRuns, (x, y) => x.runs > y.runs),
    biggestWinByWickets: pick(
      a.biggestWinByWickets,
      b.biggestWinByWickets,
      (x, y) =>
        x.wickets > y.wickets ||
        (x.wickets === y.wickets && (x.ballsRemaining ?? 0) > (y.ballsRemaining ?? 0)),
    ),
    highestScore: pick(
      a.highestScore,
      b.highestScore,
      (x, y) => x.runs > y.runs || (x.runs === y.runs && x.balls < y.balls),
    ),
    bestBowling: pick(a.bestBowling, b.bestBowling, betterFigures),
    highestPartnership: pick(a.highestPartnership, b.highestPartnership, (x, y) => x.runs > y.runs),
    fastestFifty: pick(a.fastestFifty, b.fastestFifty, (x, y) => x.balls < y.balls),
    mostSixesInInnings: pick(
      a.mostSixesInInnings,
      b.mostSixesInInnings,
      (x, y) => x.sixes > y.sixes,
    ),
  };
}

/** Runs per dismissal; `null` until the batter has been out. */
export function battingAverage(b: BattingFigures): number | null {
  const outs = b.innings - b.notOuts;
  return outs > 0 ? b.runs / outs : null;
}

/** Runs per 100 balls. */
export function strikeRate(b: BattingFigures): number | null {
  return b.balls > 0 ? (b.runs * 100) / b.balls : null;
}

/** Runs conceded per over. */
export function economy(b: BowlingFigures, ballsPerOver: number): number | null {
  return b.legalBalls > 0 ? (b.runs * ballsPerOver) / b.legalBalls : null;
}

/** Runs conceded per wicket. */
export function bowlingAverage(b: BowlingFigures): number | null {
  return b.wickets > 0 ? b.runs / b.wickets : null;
}

/** Balls per wicket. */
export function bowlingStrikeRate(b: BowlingFigures): number | null {
  return b.wickets > 0 ? b.legalBalls / b.wickets : null;
}

export interface RateMinimums {
  ballsFaced: number;
  ballsBowled: number;
}

/**
 * Fewest balls to appear in the strike-rate and economy tables: the rules' settings, or one
 * innings' worth faced and half that bowled (T20: 120 and 60; T5: 30 and 15).
 */
export function rateMinimums(
  rules: Pick<TournamentRules, 'stats'>,
  conditions: PlayingConditions,
): RateMinimums {
  const quota =
    conditions.oversPerInnings === null ? 60 : conditions.oversPerInnings * conditions.ballsPerOver;
  return {
    ballsFaced: rules.stats.minBallsFaced ?? quota,
    ballsBowled: rules.stats.minBallsBowled ?? Math.ceil(quota / 2),
  };
}

export type LeaderboardKind =
  'runs' | 'wickets' | 'strikeRate' | 'economy' | 'sixes' | 'dismissals' | 'impact';

export interface LeaderboardRow {
  playerId: string;
  teamId: string;
  /** 1-based; players level on every count share a rank. */
  rank: number;
  value: number;
}

export interface LeaderboardOptions {
  minimums?: RateMinimums;
  /** Rows to show; players level with the last one shown are shown too. Default 10. */
  limit?: number;
  ballsPerOver?: number;
}

/** Sort keys, highest first; `null` leaves the player off the board. */
function keysFor(
  kind: LeaderboardKind,
  p: PlayerStats,
  minimums: RateMinimums,
  ballsPerOver: number,
): number[] | null {
  const { batting: bat, bowling: bowl, fielding: field } = p;
  switch (kind) {
    case 'runs':
      return bat.runs > 0 ? [bat.runs, -bat.balls] : null;
    case 'wickets':
      // Level on wickets: the better economy.
      return bowl.wickets > 0 ? [bowl.wickets, -bowl.runs / bowl.legalBalls] : null;
    case 'strikeRate':
      return bat.balls > 0 && bat.balls >= minimums.ballsFaced
        ? [strikeRate(bat)!, bat.runs]
        : null;
    case 'economy':
      return bowl.legalBalls > 0 && bowl.legalBalls >= minimums.ballsBowled
        ? [-economy(bowl, ballsPerOver)!, bowl.legalBalls]
        : null;
    case 'sixes':
      return bat.sixes > 0 ? [bat.sixes, -bat.balls] : null;
    case 'dismissals': {
      const total = field.catches + field.runOuts + field.stumpings;
      return total > 0 ? [total, field.catches] : null;
    }
    case 'impact':
      return [p.impact];
  }
}

function valueOf(kind: LeaderboardKind, p: PlayerStats, ballsPerOver: number): number {
  switch (kind) {
    case 'runs':
      return p.batting.runs;
    case 'wickets':
      return p.bowling.wickets;
    case 'strikeRate':
      return strikeRate(p.batting)!;
    case 'economy':
      return economy(p.bowling, ballsPerOver)!;
    case 'sixes':
      return p.batting.sixes;
    case 'dismissals':
      return p.fielding.catches + p.fielding.runOuts + p.fielding.stumpings;
    case 'impact':
      return p.impact;
  }
}

const sameKeys = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]!) < 1e-9);

/** A top-N table. Players level on every count share a rank and are listed by id. */
export function leaderboard(
  players: readonly PlayerStats[],
  kind: LeaderboardKind,
  {
    minimums = { ballsFaced: 0, ballsBowled: 0 },
    limit = 10,
    ballsPerOver = 6,
  }: LeaderboardOptions = {},
): LeaderboardRow[] {
  const ranked = players
    .map((p) => ({ p, keys: keysFor(kind, p, minimums, ballsPerOver) }))
    .filter((x): x is { p: PlayerStats; keys: number[] } => x.keys !== null)
    .sort((a, b) => {
      for (const [i, key] of a.keys.entries()) {
        const diff = b.keys[i]! - key;
        if (Math.abs(diff) >= 1e-9) return diff;
      }
      return a.p.playerId.localeCompare(b.p.playerId);
    });
  const rows: LeaderboardRow[] = [];
  for (const [i, { p, keys }] of ranked.entries()) {
    const previous = ranked[i - 1];
    const rank = previous && sameKeys(previous.keys, keys) ? rows[i - 1]!.rank : i + 1;
    if (i >= limit && rank !== rows[i - 1]?.rank) break;
    rows.push({
      playerId: p.playerId,
      teamId: p.teamId,
      rank,
      value: valueOf(kind, p, ballsPerOver),
    });
  }
  return rows;
}

/** A suggested winner, or several when they are level on every count. */
export interface AwardSuggestion {
  playerIds: string[];
  value: number;
}

export type AwardKey =
  | 'bestBatter'
  | 'bestBowler'
  | 'bestFielder'
  | 'bestStrikeRate'
  | 'bestEconomy'
  | 'mostSixes'
  | 'mvp';

const AWARD_BOARDS: Record<AwardKey, LeaderboardKind> = {
  bestBatter: 'runs',
  bestBowler: 'wickets',
  bestFielder: 'dismissals',
  bestStrikeRate: 'strikeRate',
  bestEconomy: 'economy',
  mostSixes: 'sixes',
  mvp: 'impact',
};

/** The app's suggestion for each award: the top of its leaderboard. The organizer decides. */
export function suggestAwards(
  players: readonly PlayerStats[],
  minimums: RateMinimums,
  ballsPerOver = 6,
): Record<AwardKey, AwardSuggestion | null> {
  const entries = Object.entries(AWARD_BOARDS).map(([award, kind]) => {
    const top = leaderboard(players, kind, { minimums, limit: 1, ballsPerOver }).filter(
      (row) => row.rank === 1,
    );
    const suggestion =
      top.length > 0 ? { playerIds: top.map((r) => r.playerId), value: top[0]!.value } : null;
    return [award, suggestion] as const;
  });
  return Object.fromEntries(entries) as Record<AwardKey, AwardSuggestion | null>;
}
