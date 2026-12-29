import {
  applyEvent,
  createMatch,
  formatOvers,
  resolveEvents,
  type InningsState,
  type MatchState,
} from '@cricoraa/engine';
import type { MatchEvent, PlayingConditions, TeamSide } from '@cricoraa/schema';
import type { Roster } from '../scoring/session';

/**
 * The match charts (#68): worm, Manhattan, run rate, partnerships and phases, worked out on the
 * phone by replaying the events, so they work offline and always agree with the scorecard.
 * Super overs are left out, as in published charts.
 */

/** One over of an innings: what was scored in it, and the score when it ended. */
export type OverPoint = {
  /** 1-based, as scorers count. */
  over: number;
  runs: number;
  wickets: number;
  total: number;
  totalWickets: number;
  /** Legal balls bowled in the innings by the end of this over. */
  legalBalls: number;
};

export type Stand = {
  /** The wicket it was for: 1 for the openers. */
  wicket: number;
  names: [string, string];
  runs: number;
  balls: number;
  /** Not ended by a wicket: still going, or the innings ended with them in. */
  unbroken: boolean;
};

export type Phase = { name: string; fromOver: number; toOver: number };

export type PhaseLine = Phase & { runs: number; wickets: number; legalBalls: number };

export type InningsChart = {
  battingSide: TeamSide;
  team: string;
  runs: number;
  wickets: number;
  /** "9.4". */
  overs: string;
  legalBalls: number;
  /** The overs the innings could last, after any rain revision; null with no limit. */
  oversLimit: number | null;
  /** The chase's target, when there is one. */
  target: number | null;
  ballsLimit: number | null;
  overList: OverPoint[];
  stands: Stand[];
  phases: PhaseLine[];
};

/**
 * The phases of an innings of `overs` overs. Several powerplays (as in a 50-over match) are the
 * phases themselves. With one, the overs after it are the middle, and the last quarter (rounded
 * up) is the death. With none, the overs before the death are the early overs.
 */
export function phasesOf(conditions: PlayingConditions, overs: number | null): Phase[] {
  if (overs === null || overs < 2) return [];
  const powerplays = conditions.powerplays
    .filter((p) => p.fromOver <= overs)
    .map((p) => ({ fromOver: p.fromOver, toOver: Math.min(p.toOver, overs) }));
  if (powerplays.length > 1) {
    return powerplays.map((p, i) => ({ name: `Powerplay ${i + 1}`, ...p }));
  }
  const pp = powerplays[0];
  const deathFrom = Math.max(overs - Math.ceil(overs / 4) + 1, (pp?.toOver ?? 0) + 1);
  const phases: Phase[] = [];
  if (pp) phases.push({ name: 'Powerplay', ...pp });
  const middleFrom = (pp?.toOver ?? 0) + 1;
  if (middleFrom < deathFrom) {
    phases.push({
      name: pp ? 'Middle' : 'Early overs',
      fromOver: middleFrom,
      toOver: deathFrom - 1,
    });
  }
  if (deathFrom <= overs) phases.push({ name: 'Death', fromOver: deathFrom, toOver: overs });
  return phases;
}

/** Runs, wickets and balls in each phase, from the over list. */
function phaseLines(phases: Phase[], overList: OverPoint[], bpo: number): PhaseLine[] {
  return phases.map((phase) => {
    const overs = overList.filter((o) => o.over >= phase.fromOver && o.over <= phase.toOver);
    const before = overList.find((o) => o.over === phase.fromOver - 1);
    const last = overs.at(-1);
    return {
      ...phase,
      runs: overs.reduce((sum, o) => sum + o.runs, 0),
      wickets: overs.reduce((sum, o) => sum + o.wickets, 0),
      legalBalls: last ? last.legalBalls - (before?.legalBalls ?? (phase.fromOver - 1) * bpo) : 0,
    };
  });
}

/** Every main innings, in batting order, with what each chart needs. */
export function matchCharts(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
): InningsChart[] {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return [];
  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const bpo = conditions.ballsPerOver;

  type Tally = {
    overs: Map<number, OverPoint>;
    stands: Stand[];
    stand: Stand | null;
    pair: string;
  };
  const tallies: Tally[] = [];
  let state: MatchState = createMatch(conditions);

  for (const event of resolved.value) {
    const count = state.innings.length;
    const before = state.innings.at(-1);
    const r = applyEvent(state, event);
    if (!r.ok) break;
    state = r.value;
    const inn = state.innings.at(-1);
    if (!inn) continue;
    while (tallies.length < state.innings.length) {
      tallies.push({ overs: new Map(), stands: [], stand: null, pair: '' });
    }
    const tally = tallies[state.innings.length - 1]!;
    // The innings this event scored in, as it stood before; null when the event opened it.
    const was = state.innings.length === count ? (before ?? null) : null;
    const runs = inn.runs - (was?.runs ?? 0);
    const wickets = inn.wickets - (was?.wickets ?? 0);

    if (was && (runs !== 0 || wickets !== 0 || inn.legalBalls !== was.legalBalls)) {
      // A ball belongs to the over it was bowled in: a wide keeps the over's number.
      const over = Math.floor(was.legalBalls / bpo) + 1;
      const point = tally.overs.get(over) ?? {
        over,
        runs: 0,
        wickets: 0,
        total: 0,
        totalWickets: 0,
        legalBalls: 0,
      };
      point.runs += runs;
      point.wickets += wickets;
      point.total = inn.runs;
      point.totalWickets = inn.wickets;
      point.legalBalls = inn.legalBalls;
      tally.overs.set(over, point);
      if (tally.stand && event.type === 'ball') {
        // A wicket ball's runs still belong to the stand it ended.
        tally.stand.runs += runs;
        tally.stand.balls += inn.legalBalls - was.legalBalls;
      }
    }

    if (wickets > 0 && tally.stand) {
      tally.stand.unbroken = false;
      tally.stands.push(tally.stand);
      tally.stand = null;
      tally.pair = '';
    }
    if (inn.strikerId && inn.nonStrikerId) {
      const pair = [inn.strikerId, inn.nonStrikerId].sort().join('|');
      if (pair !== tally.pair) {
        // A new pair without a wicket: a retirement. The old stand counts as not broken.
        if (tally.stand) tally.stands.push(tally.stand);
        const [a, b] = [inn.strikerId, inn.nonStrikerId].map((id) => names[id] ?? 'Batter');
        tally.stand = {
          wicket: inn.wickets + 1,
          names: [a!, b!],
          runs: 0,
          balls: 0,
          unbroken: true,
        };
        tally.pair = pair;
      }
    }
  }

  return state.innings.flatMap((inn: InningsState, i) => {
    if (inn.superOver !== null) return [];
    const tally = tallies[i]!;
    const overList = [...tally.overs.values()].sort((a, b) => a.over - b.over);
    const oversLimit = inn.ballsLimit === null ? null : Math.ceil(inn.ballsLimit / bpo);
    return [
      {
        battingSide: inn.battingSide,
        team: roster[inn.battingSide].name,
        runs: inn.runs,
        wickets: inn.wickets,
        overs: formatOvers(inn.legalBalls, bpo),
        legalBalls: inn.legalBalls,
        oversLimit,
        target: inn.target,
        ballsLimit: inn.ballsLimit,
        overList,
        stands: [...tally.stands, ...(tally.stand ? [tally.stand] : [])],
        phases: phaseLines(phasesOf(conditions, oversLimit), overList, bpo),
      },
    ];
  });
}

/** Runs per over, to two places: "9.40". */
export function rate(runs: number, legalBalls: number, bpo: number): string {
  return legalBalls === 0 ? '–' : ((runs * bpo) / legalBalls).toFixed(2);
}

/**
 * What the chasing side needed per over after each over: null once the chase is over, or when
 * there is no target or no limit on the overs.
 */
export function neededRates(chase: InningsChart, bpo: number): (number | null)[] {
  const { target, ballsLimit } = chase;
  return chase.overList.map((o) => {
    if (target === null || ballsLimit === null) return null;
    const left = ballsLimit - o.legalBalls;
    if (left <= 0 || o.total >= target) return null;
    return ((target - o.total) * bpo) / left;
  });
}

/** 1st, 2nd, 3rd, 4th… 11th, 12th, 13th, 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** Each chart's summary in words: the text a screen reader hears, and everyone can read. */
export function wormSummary(innings: InningsChart[]): string {
  const scores = innings.map((i) => `${i.team} ${i.runs}/${i.wickets} in ${i.overs} overs`);
  const [first, chase] = innings;
  if (!first || !chase || chase.overList.length === 0) return `${scores.join('; ')}.`;
  const ahead = chase.overList.filter((o) => {
    const then = first.overList.find((f) => f.over === o.over);
    return then !== undefined && o.total > then.total;
  }).length;
  return `${scores.join('; ')}. ${chase.team} were ahead after ${ahead} of ${chase.overList.length} overs.`;
}

export function manhattanSummary(innings: InningsChart[]): string {
  return innings
    .filter((i) => i.overList.length > 0)
    .map((i) => {
      const best = i.overList.reduce((a, b) => (b.runs > a.runs ? b : a));
      return `Best over for ${i.team}: the ${ordinal(best.over)}, ${best.runs} runs.`;
    })
    .join(' ');
}

export function rateSummary(innings: InningsChart[], bpo: number): string {
  const rates = `${innings.map((i) => `${i.team} ${rate(i.runs, i.legalBalls, bpo)}`).join(', ')} an over`;
  const chase = innings.at(-1);
  if (!chase || innings.length < 2 || chase.target === null || chase.ballsLimit === null) {
    return `Run rate: ${rates}.`;
  }
  const needed = neededRates(chase, bpo);
  const start = (chase.target * bpo) / chase.ballsLimit;
  // An over beat the rate when its own runs per over were at least what was needed going in.
  const faster = chase.overList.filter((o, i) => {
    const need = i === 0 ? start : needed[i - 1];
    const balls = o.legalBalls - (chase.overList[i - 1]?.legalBalls ?? 0);
    return need !== null && need !== undefined && balls > 0 && (o.runs * bpo) / balls >= need;
  }).length;
  return `Run rate: ${rates}. ${chase.team} scored faster than they needed in ${faster} of ${chase.overList.length} overs.`;
}

export function standsSummary(inn: InningsChart): string {
  if (inn.stands.length === 0) return `No partnerships yet for ${inn.team}.`;
  const best = inn.stands.reduce((a, b) => (b.runs > a.runs ? b : a));
  return `Biggest stand for ${inn.team}: ${best.names.join(' and ')}, ${best.runs} off ${best.balls} balls for the ${ordinal(best.wicket)} wicket.`;
}
