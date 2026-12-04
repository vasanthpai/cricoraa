/**
 * Cricsheet → golden case converter (https://cricsheet.org, data_version 1.x JSON).
 *
 * Converts a match into Cricoraa events, replaying each one through the engine so a problem is
 * reported at the exact delivery. The expected values are computed from the Cricsheet data
 * alone, never from the engine, so the golden test is an independent check.
 *
 * Matches the engine can't represent yet are skipped with a reason (super overs, revised
 * targets, absent-hurt batters, …): see docs/rules-engine.md for the planned rule modules.
 */
import {
  parseScoringEvent,
  parsePlayingConditions,
  type DismissalKind,
  type MatchEventInput,
  type PlayingConditionsInput,
  type TeamSide,
} from '@cricoraa/schema';
import { applyEvent, createMatch } from '../../src/apply-event';
import type { MatchResult, MatchState } from '../../src/types';

export interface CricsheetDelivery {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: { batter: number; extras: number; total: number; non_boundary?: boolean };
  extras?: { wides?: number; noballs?: number; byes?: number; legbyes?: number; penalty?: number };
  wickets?: { player_out: string; kind: string; fielders?: { name?: string }[] }[];
  replacements?: { role?: { in: string; out: string; reason: string; role: string }[] };
}

export interface CricsheetInnings {
  team: string;
  overs?: { over: number; deliveries: CricsheetDelivery[] }[];
  target?: { runs?: number; overs?: number };
  super_over?: boolean;
  absent_hurt?: string[];
  penalty_runs?: unknown;
  miscounted_overs?: unknown;
  declared?: boolean;
  forfeited?: boolean;
}

export interface CricsheetMatch {
  info: {
    balls_per_over?: number;
    dates: string[];
    gender?: string;
    match_type: string;
    overs?: number;
    teams: string[];
    event?: { name?: string };
    outcome: {
      winner?: string;
      by?: { runs?: number; wickets?: number };
      result?: string;
      method?: string;
      eliminator?: string;
      bowl_out?: string;
    };
  };
  innings: CricsheetInnings[];
}

export interface ExpectedInnings {
  runs: number;
  wickets: number;
  legalBalls: number;
  /** Optional in hand-written cases; Cricsheet cases always carry the full scorecard. */
  batters?: Record<string, { runs: number; balls: number }>;
  bowlers?: Record<string, { legalBalls: number; runs: number; wickets: number }>;
}

export interface GoldenCase {
  source: string;
  description: string;
  conditions: PlayingConditionsInput;
  events: MatchEventInput[];
  expected: { innings: ExpectedInnings[]; result: MatchResult };
}

export type Conversion = { ok: true; golden: GoldenCase } | { ok: false; reason: string };

/** Batters no longer cross on a catch from 1 October 2022 (Law 18.11); the engine follows it. */
const EARLIEST_DATE = '2022-10-01';

const DISMISSALS: Record<string, DismissalKind> = {
  bowled: 'bowled',
  caught: 'caught',
  'caught and bowled': 'caught',
  lbw: 'lbw',
  'run out': 'runOut',
  stumped: 'stumped',
  'hit wicket': 'hitWicket',
  'obstructing the field': 'obstructingTheField',
  'handled the ball': 'obstructingTheField',
  'hit the ball twice': 'hitTheBallTwice',
};
const RETIREMENTS: Record<string, 'hurt' | 'out'> = {
  'retired hurt': 'hurt',
  'retired not out': 'hurt',
  'retired out': 'out',
};
const BOWLER_CREDITED = new Set([
  'bowled',
  'caught',
  'caught and bowled',
  'lbw',
  'stumped',
  'hit wicket',
]);

class Skip extends Error {}

export function convertCricsheet(m: CricsheetMatch, id: string): Conversion {
  try {
    return { ok: true, golden: convert(m, id) };
  } catch (err) {
    if (err instanceof Skip) return { ok: false, reason: err.message };
    throw err;
  }
}

function conditionsFor(m: CricsheetMatch): PlayingConditionsInput {
  const { info } = m;
  if (!['T20', 'IT20', 'ODI', 'ODM'].includes(info.match_type)) {
    throw new Skip(`match type ${info.match_type}`);
  }
  if (info.overs === undefined) throw new Skip('no overs limit');
  if ((info.balls_per_over ?? 6) !== 6) throw new Skip('not 6-ball overs');
  return {
    schemaVersion: 1,
    name: `${info.overs}-over international (Cricsheet)`,
    oversPerInnings: info.overs,
    playersPerSide: 11,
    maxOversPerBowler: Math.ceil(info.overs / 5),
    extras: {
      wideRuns: 1,
      noBallRuns: 1,
      wideRebowled: true,
      noBallRebowled: true,
      freeHitOnNoBall: true,
    },
    retirement: { retireAtRuns: null, retiredHurtCanReturn: true },
    // ICC super-over rules (2 wickets, 1 over, repeat until decided) when the data has one.
    superOverOnTie: m.innings.some((inn) => inn.super_over),
  };
}

function checkSupported(m: CricsheetMatch): void {
  const { info, innings } = m;
  const date = info.dates[0] ?? '';
  if (date < EARLIEST_DATE) throw new Skip('before October 2022 (batters crossed on a catch)');
  const method = info.outcome.method;
  if (method && method !== 'D/L' && method !== 'DLS') throw new Skip(`result by ${method}`);
  if (info.outcome.bowl_out) throw new Skip('decided by bowl-out');
  if (!info.outcome.winner && info.outcome.result !== 'tie') {
    throw new Skip(`outcome ${info.outcome.result ?? 'unknown'}`);
  }
  const supers = innings.filter((inn) => inn.super_over).length;
  if (innings.length - supers !== 2 || supers % 2 !== 0) {
    throw new Skip(`${innings.length} innings`);
  }
  if (supers > 0 && !info.outcome.eliminator) throw new Skip('super over without a winner');
  for (const inn of innings) {
    if (inn.absent_hurt) throw new Skip('absent hurt batter');
    if (inn.penalty_runs) throw new Skip('penalty runs outside a delivery');
    if (inn.miscounted_overs) throw new Skip('miscounted over');
    if (inn.declared || inn.forfeited) throw new Skip('declared or forfeited');
  }
  const revision = revisedChase(m);
  if (revision && !Number.isInteger(revision.overs)) throw new Skip('revised to part of an over');
}

/**
 * The umpires' revision for the chase, if the second-innings target differs from a full chase.
 * Cricsheet doesn't record when it was announced, so the converter records it before the chase;
 * the first innings must have finished on its own (all out or its full overs).
 */
function revisedChase(m: CricsheetMatch): { overs: number; target: number } | null {
  const [first, second] = m.innings as [CricsheetInnings, CricsheetInnings];
  const firstRuns = deliveries(first).reduce((n, d) => n + d.runs.total, 0);
  const t = second.target;
  if (!t) return null;
  const overs = t.overs ?? m.info.overs!;
  const target = t.runs ?? firstRuns + 1;
  if (target === firstRuns + 1 && overs === m.info.overs) return null;
  // Same overs and no rain method: a typo in the data's target, not a revision.
  if (overs === m.info.overs && !m.info.outcome.method) return null;
  return { overs, target };
}

function deliveries(inn: CricsheetInnings): CricsheetDelivery[] {
  return (inn.overs ?? []).flatMap((o) => o.deliveries);
}

function ballEvent(d: CricsheetDelivery, where: string): MatchEventInput {
  const x = d.extras ?? {};
  if (x.noballs !== undefined && x.noballs !== 1)
    throw new Skip(`${x.noballs} no-ball runs at ${where}`);
  if (x.wides && (x.byes || x.legbyes || x.noballs)) throw new Skip(`mixed extras at ${where}`);
  const outs = (d.wickets ?? []).filter((w) => !(w.kind in RETIREMENTS));
  if (outs.length > 1) throw new Skip(`two dismissals at ${where}`);

  let extra: 'wide' | 'noBall' | 'bye' | 'legBye' | undefined;
  let extraRuns = 0;
  let noBallRunsKind: 'bye' | 'legBye' | undefined;
  if (x.wides) {
    extra = 'wide';
    extraRuns = x.wides - 1;
  } else if (x.noballs) {
    extra = 'noBall';
    extraRuns = (x.byes ?? 0) + (x.legbyes ?? 0);
    if (extraRuns > 0) noBallRunsKind = x.legbyes ? 'legBye' : 'bye';
  } else if (x.byes) {
    extra = 'bye';
    extraRuns = x.byes;
  } else if (x.legbyes) {
    extra = 'legBye';
    extraRuns = x.legbyes;
  }

  const batRuns = d.runs.batter;
  const boundary =
    !d.runs.non_boundary &&
    ((extraRuns === 0 && (batRuns === 4 || batRuns === 6)) || (batRuns === 0 && extraRuns === 4));

  // Only non-default fields, so a dot ball is just {"type":"ball"}.
  const e: MatchEventInput = { type: 'ball' };
  if (batRuns) e.batRuns = batRuns;
  if (extra) e.extra = extra;
  if (extraRuns) e.extraRuns = extraRuns;
  if (boundary) e.boundary = true;
  if (noBallRunsKind) e.noBallRunsKind = noBallRunsKind;
  const out = outs[0];
  if (out) {
    const kind = DISMISSALS[out.kind];
    if (!kind) throw new Skip(`dismissal "${out.kind}" at ${where}`);
    const fielderId = out.kind === 'caught and bowled' ? d.bowler : out.fielders?.[0]?.name;
    e.wicket = { kind, playerOutId: out.player_out, ...(fielderId ? { fielderId } : {}) };
  }
  return e;
}

function convert(m: CricsheetMatch, id: string): GoldenCase {
  const conditions = conditionsFor(m);
  checkSupported(m);
  const pc = parsePlayingConditions(conditions);
  const events: MatchEventInput[] = [];
  let state: MatchState = createMatch(pc);

  const apply = (e: MatchEventInput, where: string): void => {
    const r = applyEvent(state, parseScoringEvent(e));
    if (!r.ok) throw new Skip(`engine rejected ${e.type} at ${where}: ${r.error.message}`);
    state = r.value;
    events.push(e);
  };

  for (const [i, inn] of m.innings.entries()) {
    const side: TeamSide = inn.team === m.innings[0]!.team ? 'home' : 'away';
    let started = false;
    const balls = (inn.overs ?? []).flatMap((o) =>
      o.deliveries.map((d, b) => ({ d, where: `innings ${i + 1}, ball ${o.over}.${b + 1}` })),
    );
    for (const [k, { d, where }] of balls.entries()) {
      {
        const revision = i === 1 ? revisedChase(m) : null;
        if (!started && revision) apply({ type: 'reviseInnings', ...revision }, where);
        if (!started) {
          apply(
            {
              type: 'inningsStart',
              battingSide: side,
              strikerId: d.batter,
              nonStrikerId: d.non_striker,
              bowlerId: d.bowler,
            },
            where,
          );
          started = true;
        }
        const current = () => state.innings.at(-1)!;
        if (current().closed !== null) {
          throw new Skip(`innings closed by the engine (${current().closed}) before ${where}`);
        }
        // An injured batter replaced mid-innings is recorded as a replacement, not a dismissal.
        for (const r of d.replacements?.role ?? []) {
          const atCrease = [current().strikerId, current().nonStrikerId].includes(r.out);
          if (r.role === 'batter' && r.reason === 'injury' && atCrease) {
            apply({ type: 'retire', playerId: r.out, kind: 'hurt' }, where);
          }
        }
        if (current().bowlerId !== d.bowler)
          apply({ type: 'bowlerChange', playerId: d.bowler }, where);
        for (const player of [d.batter, d.non_striker]) {
          if (current().strikerId !== player && current().nonStrikerId !== player) {
            apply({ type: 'batterIn', playerId: player }, where);
          }
        }
        if (current().strikerId !== d.batter || current().nonStrikerId !== d.non_striker) {
          throw new Skip(
            `strike mismatch at ${where}: engine ${current().strikerId} / ${current().nonStrikerId}, ` +
              `Cricsheet ${d.batter} / ${d.non_striker}`,
          );
        }
        const ball = ballEvent(d, where);
        if (ball.type === 'ball' && ball.wicket && crossedOnRunOut(state, ball, balls[k + 1]?.d)) {
          ball.wicket.crossed = true;
        }
        apply(ball, where);
        if (d.extras?.penalty) apply({ type: 'penalty', side, runs: d.extras.penalty }, where);
        for (const w of d.wickets ?? []) {
          const kind = RETIREMENTS[w.kind];
          if (kind) apply({ type: 'retire', playerId: w.player_out, kind }, where);
        }
      }
    }
    // The data ended the innings but the engine is still waiting: a retired-hurt batter
    // couldn't return, so the side was all out.
    const open = state.innings.at(-1);
    if (open && open.closed === null) {
      const where = `end of innings ${i + 1}`;
      const stuck = open.strikerId === null || open.nonStrikerId === null;
      // Cut short by rain at the end of an over: the umpires revised the overs.
      if (!stuck && open.legalBalls > 0 && open.legalBalls % 6 === 0) {
        apply({ type: 'reviseInnings', overs: open.legalBalls / 6 }, where);
      } else {
        apply({ type: 'inningsEnd', reason: 'allOut' }, where);
      }
    }
  }

  const [home, away] = m.innings.map((inn) => inn.team) as [string, string];
  const date = m.info.dates[0];
  return {
    source: `cricsheet:${id}`,
    description:
      `${home} v ${away}, ${m.info.event?.name ?? 'match'}, ${date} (${m.info.gender ?? ''} ${m.info.match_type})`.replace(
        '( ',
        '(',
      ),
    conditions,
    events,
    expected: {
      innings: m.innings.map(expectedInnings),
      result: expectedResult(m, home),
    },
  };
}

/**
 * Cricsheet doesn't say whether the batters crossed before a run out. Work it out from the
 * surviving batter's end on the next ball: if replaying without a crossing leaves them at the
 * other end, they had crossed.
 */
function crossedOnRunOut(
  state: MatchState,
  ball: Extract<MatchEventInput, { type: 'ball' }>,
  next: CricsheetDelivery | undefined,
): boolean {
  const w = ball.wicket;
  if (!w || (w.kind !== 'runOut' && w.kind !== 'obstructingTheField') || !next) return false;
  const before = state.innings.at(-1)!;
  const survivor = [before.strikerId, before.nonStrikerId].find((p) => p !== w.playerOutId);
  if (!survivor) return false;
  const r = applyEvent(state, parseScoringEvent(ball));
  if (!r.ok) return false;
  const after = r.value.innings.at(-1)!;
  if (after.closed !== null) return false;
  const engineFaces = after.strikerId === survivor;
  const nextFaces = next.batter === survivor;
  const inNext = nextFaces || next.non_striker === survivor;
  return inNext && engineFaces !== nextFaces;
}

function expectedInnings(inn: CricsheetInnings): ExpectedInnings {
  const batters: Required<ExpectedInnings>['batters'] = {};
  const bowlers: Required<ExpectedInnings>['bowlers'] = {};
  const e = { runs: 0, wickets: 0, legalBalls: 0, batters, bowlers };
  for (const d of deliveries(inn)) {
    const x = d.extras ?? {};
    const legal = !x.wides && !x.noballs;
    e.runs += d.runs.total;
    if (legal) e.legalBalls += 1;
    for (const p of [d.batter, d.non_striker]) batters[p] ??= { runs: 0, balls: 0 };
    batters[d.batter]!.runs += d.runs.batter;
    if (!x.wides) batters[d.batter]!.balls += 1;
    const bowler = (bowlers[d.bowler] ??= { legalBalls: 0, runs: 0, wickets: 0 });
    if (legal) bowler.legalBalls += 1;
    bowler.runs += d.runs.batter + (x.wides ?? 0) + (x.noballs ?? 0);
    for (const w of d.wickets ?? []) {
      if (w.kind !== 'retired hurt' && w.kind !== 'retired not out') e.wickets += 1;
      if (BOWLER_CREDITED.has(w.kind)) bowler.wickets += 1;
    }
  }
  return e;
}

function expectedResult(m: CricsheetMatch, homeTeam: string): MatchResult {
  const o = m.info.outcome;
  const revision = revisedChase(m);
  const flag = revision ? { revisedTarget: true as const } : {};
  if (o.eliminator) {
    const winner: TeamSide = o.eliminator === homeTeam ? 'home' : 'away';
    const round = m.innings.filter((inn) => inn.super_over).length / 2;
    return { kind: 'win', winner, margin: { type: 'superOver', round } };
  }
  if (!o.winner) return { kind: 'tie', ...flag };
  const winner: TeamSide = o.winner === homeTeam ? 'home' : 'away';
  if (o.by?.runs !== undefined)
    return { kind: 'win', winner, margin: { type: 'runs', runs: o.by.runs }, ...flag };
  const limit = (revision?.overs ?? m.info.overs ?? 0) * 6;
  const chaseBalls = deliveries(m.innings[1]!).filter(
    (d) => !d.extras?.wides && !d.extras?.noballs,
  ).length;
  return {
    kind: 'win',
    winner,
    margin: { type: 'wickets', wickets: o.by?.wickets ?? 0, ballsRemaining: limit - chaseBalls },
    ...flag,
  };
}

/** Compare a replayed state with a golden case; returns the first difference, or null. */
export function diffGolden(state: MatchState, expected: GoldenCase['expected']): string | null {
  for (const [i, want] of expected.innings.entries()) {
    const got = state.innings[i];
    if (!got) return `innings ${i + 1} missing`;
    for (const k of ['runs', 'wickets', 'legalBalls'] as const) {
      if (got[k] !== want[k]) return `innings ${i + 1} ${k}: engine ${got[k]}, expected ${want[k]}`;
    }
    for (const [name, b] of Object.entries(want.batters ?? {})) {
      const g = got.batters[name];
      if (!g || g.runs !== b.runs || g.balls !== b.balls) {
        return `innings ${i + 1} batter ${name}: engine ${g?.runs}(${g?.balls}), expected ${b.runs}(${b.balls})`;
      }
    }
    for (const [name, b] of Object.entries(want.bowlers ?? {})) {
      const g = got.bowlers[name];
      if (!g || g.runs !== b.runs || g.legalBalls !== b.legalBalls || g.wickets !== b.wickets) {
        return (
          `innings ${i + 1} bowler ${name}: engine ${g?.legalBalls}b ${g?.runs}r ${g?.wickets}w, ` +
          `expected ${b.legalBalls}b ${b.runs}r ${b.wickets}w`
        );
      }
    }
  }
  if (JSON.stringify(state.result) !== JSON.stringify(expected.result)) {
    return `result: engine ${JSON.stringify(state.result)}, expected ${JSON.stringify(expected.result)}`;
  }
  return null;
}
