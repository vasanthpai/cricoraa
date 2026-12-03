import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type PlayingConditions,
  type PlayingConditionsInput,
  type PresetKey,
} from '@cricoraa/schema';
import { replay } from '../src/replay';
import type { EngineResult, MatchState } from '../src/types';

export function conditions(
  preset: PresetKey,
  overrides: Partial<PlayingConditionsInput> = {},
): PlayingConditions {
  return parsePlayingConditions({ ...getPreset(preset), ...overrides });
}

export function run(c: PlayingConditions, events: MatchEventInput[]): EngineResult<MatchState> {
  return replay(c, events.map(parseMatchEvent));
}

/** Replay and throw with a readable message if the engine rejects an event. */
export function play(c: PlayingConditions, events: MatchEventInput[]): MatchState {
  const r = run(c, events);
  if (!r.ok) {
    throw new Error(
      `Engine rejected event ${r.error.eventIndex}: ${r.error.code} — ${r.error.message}`,
    );
  }
  return r.value;
}

export const start = (
  battingSide: 'home' | 'away' = 'home',
  strikerId = battingSide === 'home' ? 'h1' : 'a1',
  nonStrikerId: string | null = battingSide === 'home' ? 'h2' : 'a2',
  bowlerId = battingSide === 'home' ? 'a1' : 'h1',
): MatchEventInput => ({ type: 'inningsStart', battingSide, strikerId, nonStrikerId, bowlerId });

export const dot = (): MatchEventInput => ({ type: 'ball' });
export const runs = (batRuns: number, boundary = false): MatchEventInput => ({
  type: 'ball',
  batRuns,
  boundary,
});
export const wide = (extraRuns = 0): MatchEventInput => ({
  type: 'ball',
  extra: 'wide',
  extraRuns,
});
export const noBall = (batRuns = 0): MatchEventInput => ({
  type: 'ball',
  extra: 'noBall',
  batRuns,
});
export const bye = (extraRuns: number): MatchEventInput => ({
  type: 'ball',
  extra: 'bye',
  extraRuns,
});
export const bowled = (playerOutId: string): MatchEventInput => ({
  type: 'ball',
  wicket: { kind: 'bowled', playerOutId },
});
export const bowler = (playerId: string): MatchEventInput => ({ type: 'bowlerChange', playerId });
export const batterIn = (playerId: string): MatchEventInput => ({ type: 'batterIn', playerId });

export function repeat(n: number, e: () => MatchEventInput): MatchEventInput[] {
  return Array.from({ length: n }, e);
}

/** One complete over of dots by the given bowler (bowler change first). */
export function dotOver(bowlerId: string, balls = 6): MatchEventInput[] {
  return [bowler(bowlerId), ...repeat(balls, dot)];
}
