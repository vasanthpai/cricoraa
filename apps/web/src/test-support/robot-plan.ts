/**
 * The robot scorer's plan: a real match (a golden case from Cricsheet) turned into the taps a
 * scorer makes on the scoring screen. Each tap is checked here, with the app's own event
 * builders, to give exactly the delivery the real match had; the Playwright robot
 * (e2e/robot) then makes those taps on the real app and compares the totals.
 *
 * A match the screen can't express (a mid-over bowler change, …) gets a reason
 * instead of a plan: each reason is a gap in the scoring screen worth knowing about.
 */
import { applyEvent, type MatchResult, type MatchState } from '@cricoraa/engine';
import {
  parseMatchEvent,
  parsePlayingConditions,
  type BallEvent,
  type MatchEvent,
  type MatchEventInput,
  type PlayingConditions,
  type PlayingConditionsInput,
  type TeamSide,
} from '@cricoraa/schema';
import {
  DISMISSALS,
  EITHER_BATTER,
  NEEDS_FIELDER,
  ballEvent,
  bowlerChangeEvent,
  extraBallEvent,
  nextStep,
  penaltyEvent,
  replayStart,
  retireEvent,
  wicketEvent,
  type Delivery,
  type ExtraChoice,
  type Roster,
  type WicketChoice,
} from '../features/scoring/session';
import { currentTarget, revision } from '../features/scoring/interruptions';

/** A golden case as stored in packages/engine/test/golden. */
export type GoldenCase = {
  source: string;
  description: string;
  conditions: PlayingConditionsInput;
  events: MatchEventInput[];
  expected: {
    innings: {
      runs: number;
      wickets: number;
      legalBalls: number;
      batters?: Record<string, { runs: number; balls: number }>;
      bowlers?: Record<string, { legalBalls: number; runs: number; wickets: number }>;
    }[];
    result: MatchResult;
  };
};

/** One thing the scorer does, named as the screen names it. Players are named, not ids. */
export type Tap =
  | { kind: 'openers'; striker: string; nonStriker: string | null; bowler: string }
  | { kind: 'batter'; name: string }
  | { kind: 'bowler'; name: string }
  /** A button on the runs pad; `more` = behind "More runs". */
  | { kind: 'runs'; button: string; more: boolean }
  /** An extras button, then (for a no-ball's byes) where the runs came from, then the runs. */
  | { kind: 'extra'; button: string; sheet: string; from?: string; option: string }
  | {
      kind: 'wicket';
      delivery: string;
      how: string;
      /** Only when it isn't the striker (run out of the non-striker). */
      out?: string;
      runs?: number;
      /** "Byes" or "Leg byes" when a run out came while running them. */
      runsFrom?: string;
      crossed?: boolean;
      fielder?: string;
    }
  /** During an over: the "Change bowler" sheet, whose picker title depends on balls bowled. */
  | { kind: 'changeBowler'; name: string; title: string }
  /** On the ball pad, or (`offPad`) beside the next bowler or batter picker. */
  | { kind: 'retire'; name: string; how: 'hurt' | 'out'; offPad: boolean }
  | { kind: 'penalty'; team: string; offPad: boolean }
  /** Rain: the sheet's two fields. No target before the chase. */
  | { kind: 'revise'; overs: number; target: number | null }
  /** Nobody left to bat but a retired-hurt batter. */
  | { kind: 'allOut' };

export type Side = { name: string; players: string[]; keeper: string | null };

export type RobotPlan = {
  source: string;
  description: string;
  conditions: PlayingConditions;
  battingFirst: TeamSide;
  teams: Record<TeamSide, Side>;
  taps: Tap[];
  expected: GoldenCase['expected'];
};

export type PlanResult = { ok: true; plan: RobotPlan } | { ok: false; reason: string };

const RUN_BUTTONS: Record<string, { button: string; more: boolean }> = {
  '0': { button: '0 runs', more: false },
  '1': { button: '1 run', more: false },
  '2': { button: '2 runs', more: false },
  '3': { button: '3 runs', more: false },
  '4b': { button: 'Four, 4 runs', more: false },
  '6b': { button: 'Six, 6 runs', more: false },
  '4': { button: '4 run (not a boundary)', more: true },
  '5': { button: '5 runs', more: true },
  '7': { button: '7 runs', more: true },
};

const EXTRA_SCREEN = {
  wide: { button: 'Wide', sheet: 'Wide' },
  noBall: { button: 'No-ball', sheet: 'No-ball' },
  bye: { button: 'Bye', sheet: 'Byes' },
  legBye: { button: 'Leg bye', sheet: 'Leg byes' },
} as const;

/** The option label in the extras sheet, exactly as ExtraSheet writes it. */
function extraOption(choice: ExtraChoice): string {
  const { runs } = choice;
  if (choice.kind === 'wide') {
    return runs === 0 ? 'Wide only' : runs === 4 ? '+4 (boundary)' : `+${runs} run`;
  }
  if (choice.kind === 'noBall') {
    if (runs === 0) return 'No-ball only';
    return runs === 4 || runs === 6 ? `+${runs} (boundary)` : `+${runs}`;
  }
  return runs === 4 ? '4 (boundary)' : String(runs);
}

const sameState = (a: MatchState, b: MatchState) => JSON.stringify(a) === JSON.stringify(b);

/** The batting order and attack each side needs, in order of appearance. */
function squads(events: MatchEvent[]): Record<TeamSide, { needed: string[]; fielders: string[] }> {
  const sides = {
    home: { needed: [] as string[], fielders: [] as string[] },
    away: { needed: [] as string[], fielders: [] as string[] },
  };
  const add = (list: string[], name: string | null | undefined) => {
    if (name && !list.includes(name)) list.push(name);
  };
  let batting: TeamSide = 'home';
  const fielding = () => (batting === 'home' ? 'away' : 'home');
  for (const e of events) {
    if (e.type === 'inningsStart') {
      batting = e.battingSide;
      add(sides[batting].needed, e.strikerId);
      add(sides[batting].needed, e.nonStrikerId);
      add(sides[fielding()].needed, e.bowlerId);
    } else if (e.type === 'batterIn' || e.type === 'retire') {
      add(sides[batting].needed, e.playerId);
    } else if (e.type === 'bowlerChange') {
      add(sides[fielding()].needed, e.playerId);
    } else if (e.type === 'ball' && e.wicket) {
      add(sides[batting].needed, e.wicket.playerOutId);
      add(sides[fielding()].fielders, e.wicket.fielderId);
    }
  }
  return sides;
}

function teamNames(description: string): [string, string] {
  const [home = 'Home', away = 'Away'] = description.split(',')[0]!.split(' v ');
  return [home.trim().slice(0, 80), away.trim().slice(0, 80)];
}

export function planMatch(golden: GoldenCase): PlanResult {
  const conditions = parsePlayingConditions(golden.conditions);
  const events = golden.events.map(parseMatchEvent);

  // Each side's XI: everyone who batted or bowled, then fielders, then reserves to fill it.
  const needs = squads(events);
  const [homeName, awayName] = teamNames(golden.description);
  const teams = {} as Record<TeamSide, Side>;
  for (const side of ['home', 'away'] as const) {
    const players = [...needs[side].needed];
    if (players.length > conditions.playersPerSide) {
      return { ok: false, reason: `${side} used more than ${conditions.playersPerSide} players` };
    }
    for (const fielder of needs[side].fielders) {
      if (players.length < conditions.playersPerSide && !players.includes(fielder)) {
        players.push(fielder);
      }
    }
    for (let n = 1; players.length < conditions.playersPerSide; n += 1) {
      players.push(`${side === 'home' ? 'Home' : 'Away'} reserve ${n}`);
    }
    teams[side] = { name: side === 'home' ? homeName : awayName, players, keeper: null };
  }
  const everyone = [...teams.home.players, ...teams.away.players];
  if (new Set(everyone).size !== everyone.length) {
    return { ok: false, reason: 'two players share a name, so the screen can’t tell them apart' };
  }
  // The keeper is whoever made a stumping: the wicket sheet picks the keeper for a stumping.
  for (const e of events) {
    if (e.type === 'ball' && e.wicket?.kind === 'stumped' && e.wicket.fielderId) {
      const side = teams.home.players.includes(e.wicket.fielderId) ? 'home' : 'away';
      teams[side].keeper ??= e.wicket.fielderId;
    }
  }

  const first = events.find((e) => e.type === 'inningsStart');
  const battingFirst: TeamSide = first?.type === 'inningsStart' ? first.battingSide : 'home';
  const taps: Tap[] = [];
  let state = replayStart(conditions);

  const queue = [...events];
  for (let index = 0; index < queue.length; index += 1) {
    let step = nextStep(state, battingFirst);
    // After a wicket on an over's last ball, Cricsheet names the new bowler first; the screen
    // asks for the new batter first. Same match, other order.
    const following = queue[index + 1];
    if (
      queue[index]!.type === 'bowlerChange' &&
      step.kind === 'batter' &&
      following?.type === 'batterIn'
    ) {
      [queue[index], queue[index + 1]] = [following, queue[index]!];
      step = nextStep(state, battingFirst);
    }
    let golden_event = queue[index]!;
    const where = `event ${index + 1} (${golden_event.type})`;
    let tap: Tap;
    let appEvent: MatchEvent;

    if (golden_event.type === 'inningsStart') {
      if (step.kind !== 'openers' || step.battingSide !== golden_event.battingSide) {
        return { ok: false, reason: `${where}: the screen isn't asking for openers here` };
      }
      tap = {
        kind: 'openers',
        striker: golden_event.strikerId,
        nonStriker: golden_event.nonStrikerId,
        bowler: golden_event.bowlerId,
      };
      appEvent = golden_event;
    } else if (golden_event.type === 'batterIn') {
      if (step.kind !== 'batter') return { ok: false, reason: `${where}: no new batter asked for` };
      tap = { kind: 'batter', name: golden_event.playerId };
      appEvent = golden_event;
    } else if (golden_event.type === 'bowlerChange') {
      if (step.kind === 'ball') {
        const started = (state.innings.at(-1)!.thisOverBowlerIds ?? []).length > 0;
        tap = {
          kind: 'changeBowler',
          name: golden_event.playerId,
          title: started ? 'Who finishes the over?' : 'Who bowls this over?',
        };
      } else if (step.kind === 'bowler') {
        tap = { kind: 'bowler', name: golden_event.playerId };
      } else {
        return { ok: false, reason: `${where}: no bowler change possible here` };
      }
      appEvent = bowlerChangeEvent(state, golden_event.playerId);
    } else if (golden_event.type === 'retire') {
      if (step.kind !== 'ball' && step.kind !== 'bowler' && step.kind !== 'batter') {
        return { ok: false, reason: `${where}: retirement off the pad` };
      }
      if (golden_event.kind !== 'hurt' && golden_event.kind !== 'out') {
        return {
          ok: false,
          reason: `${where}: ${golden_event.kind} retirement isn't on the screen`,
        };
      }
      tap = {
        kind: 'retire',
        name: golden_event.playerId,
        how: golden_event.kind,
        offPad: step.kind !== 'ball',
      };
      appEvent = retireEvent(golden_event.playerId, golden_event.kind);
    } else if (golden_event.type === 'penalty') {
      if (!['ball', 'bowler', 'batter'].includes(step.kind) || golden_event.runs !== 5) {
        return {
          ok: false,
          reason: `${where}: only 5 penalty runs, between balls or overs, can be entered`,
        };
      }
      tap = {
        kind: 'penalty',
        team: teams[golden_event.side].name,
        offPad: step.kind !== 'ball',
      };
      appEvent = penaltyEvent(golden_event.side, 5);
    } else if (golden_event.type === 'ball') {
      if (step.kind !== 'ball') return { ok: false, reason: `${where}: no ball expected here` };
      // A catch by a substitute (not in the XI) is entered without the fielder: same totals.
      const fielding: TeamSide = state.innings.at(-1)!.battingSide === 'home' ? 'away' : 'home';
      const fielder = golden_event.wicket?.fielderId;
      if (golden_event.wicket && fielder && !teams[fielding].players.includes(fielder)) {
        const { fielderId: _substitute, ...wicket } = golden_event.wicket;
        golden_event = { ...golden_event, wicket };
      }
      const planned = ballTap(state, golden_event, teams);
      if (!planned.ok) return { ok: false, reason: `${where}: ${planned.reason}` };
      ({ tap, event: appEvent } = planned);
    } else if (golden_event.type === 'reviseInnings') {
      const target = golden_event.target ?? currentTarget(state);
      const typed = revision(
        state,
        { overs: String(golden_event.overs), target: target?.toString() ?? '' },
        teamsRoster(teams),
      );
      if (!typed.ok) return { ok: false, reason: `${where}: ${typed.error}` };
      tap = { kind: 'revise', overs: golden_event.overs, target };
      appEvent = typed.event;
    } else if (golden_event.type === 'inningsEnd' && golden_event.reason === 'allOut') {
      if (step.kind !== 'batter') return { ok: false, reason: `${where}: no new batter asked for` };
      tap = { kind: 'allOut' };
      appEvent = golden_event;
    } else {
      return { ok: false, reason: `${where}: not something a scorer enters` };
    }

    // The tap must give exactly the real match's delivery.
    const real = applyEvent(state, golden_event);
    const app = applyEvent(state, appEvent);
    if (!real.ok)
      return { ok: false, reason: `${where}: the engine refused it (${real.error.message})` };
    if (!app.ok || !sameState(real.value, app.value)) {
      return { ok: false, reason: `${where}: the screen can't enter this exact delivery` };
    }
    taps.push(tap);
    state = real.value;
  }

  if (JSON.stringify(state.result) !== JSON.stringify(golden.expected.result)) {
    return { ok: false, reason: 'the taps don’t reach the official result' };
  }
  return {
    ok: true,
    plan: {
      source: golden.source,
      description: golden.description,
      conditions,
      battingFirst,
      teams,
      taps,
      expected: golden.expected,
    },
  };
}

const teamsRoster = (teams: Record<TeamSide, Side>): Roster => ({
  home: { name: teams.home.name, players: [] },
  away: { name: teams.away.name, players: [] },
});

function ballTap(
  state: MatchState,
  e: BallEvent,
  teams: Record<TeamSide, Side>,
): { ok: true; tap: Tap; event: BallEvent } | { ok: false; reason: string } {
  const inn = state.innings.at(-1)!;
  if (e.wicket) {
    const byes =
      e.extra === 'bye' || e.extra === 'legBye' || (e.extra === 'noBall' && e.extraRuns > 0);
    const runsFrom: 'bat' | 'bye' | 'legBye' = !byes
      ? 'bat'
      : e.extra === 'noBall'
        ? (e.noBallRunsKind ?? 'bye')
        : (e.extra as 'bye' | 'legBye');
    if (byes && (!EITHER_BATTER.has(e.wicket.kind) || e.batRuns > 0)) {
      return { ok: false, reason: 'a wicket with byes can’t be entered' };
    }
    const delivery: Delivery =
      e.extra === 'wide' ? 'wide' : e.extra === 'noBall' ? 'noBall' : 'legal';
    const runs = delivery === 'wide' || byes ? e.extraRuns : e.batRuns;
    if (runs > 3) return { ok: false, reason: 'more than 3 runs before a run out' };
    const fielding: TeamSide = inn.battingSide === 'home' ? 'away' : 'home';
    // A fielder who isn't in the XI (a substitute) can't be picked; the totals don't change.
    const fielderId =
      e.wicket.fielderId && teams[fielding].players.includes(e.wicket.fielderId)
        ? e.wicket.fielderId
        : undefined;
    const choice: WicketChoice = {
      kind: e.wicket.kind,
      delivery,
      playerOutId: e.wicket.playerOutId,
      fielderId,
      runs: EITHER_BATTER.has(e.wicket.kind) ? runs : 0,
      runsFrom: delivery === 'wide' ? undefined : runsFrom,
      crossed: EITHER_BATTER.has(e.wicket.kind) ? (e.wicket.crossed ?? false) : undefined,
    };
    const how = DISMISSALS.find((d) => d.kind === e.wicket!.kind)?.label;
    if (!how) return { ok: false, reason: `${e.wicket.kind} isn't on the wicket sheet` };
    const either = EITHER_BATTER.has(e.wicket.kind);
    const tap: Tap = {
      kind: 'wicket',
      delivery:
        delivery === 'legal'
          ? inn.freeHit
            ? 'Free hit'
            : 'Legal'
          : delivery === 'wide'
            ? 'Wide'
            : 'No-ball',
      how,
      out: either && e.wicket.playerOutId !== inn.strikerId ? e.wicket.playerOutId : undefined,
      runs: either ? runs : undefined,
      runsFrom: runsFrom === 'bat' ? undefined : runsFrom === 'bye' ? 'Byes' : 'Leg byes',
      crossed: either ? (e.wicket.crossed ?? false) : undefined,
      fielder: NEEDS_FIELDER.has(e.wicket.kind) ? fielderId : undefined,
    };
    return { ok: true, tap, event: wicketEvent(state, choice) };
  }

  if (e.extra) {
    let choice: ExtraChoice;
    if (e.extra === 'noBall') {
      choice =
        e.extraRuns > 0
          ? { kind: 'noBall', runs: e.extraRuns, from: e.noBallRunsKind ?? 'bye' }
          : { kind: 'noBall', runs: e.batRuns, from: 'bat' };
      const allowed = choice.from === 'bat' ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4];
      if (!allowed.includes(choice.runs)) return { ok: false, reason: 'no-ball runs off the pad' };
    } else {
      choice = { kind: e.extra, runs: e.extraRuns };
      const allowed = e.extra === 'wide' ? [0, 1, 2, 3, 4] : [1, 2, 3, 4, 5];
      if (!allowed.includes(choice.runs))
        return { ok: false, reason: `${e.extra} runs off the pad` };
    }
    const screen = EXTRA_SCREEN[e.extra];
    const from =
      choice.kind === 'noBall' && choice.from !== 'bat'
        ? choice.from === 'bye'
          ? 'Byes'
          : 'Leg byes'
        : undefined;
    return {
      ok: true,
      tap: { kind: 'extra', ...screen, from, option: extraOption(choice) },
      event: extraBallEvent(state, choice),
    };
  }

  const key = `${e.batRuns}${e.boundary ? 'b' : ''}`;
  const button = RUN_BUTTONS[key];
  if (!button)
    return {
      ok: false,
      reason: `${e.batRuns} runs${e.boundary ? ' (boundary)' : ''} isn't on the pad`,
    };
  return {
    ok: true,
    tap: { kind: 'runs', ...button },
    event: ballEvent(state, e.batRuns, e.boundary),
  };
}
