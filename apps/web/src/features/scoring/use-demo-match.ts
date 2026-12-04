import { useMemo, useState } from 'react';
import { applyEvent, createMatch, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseScoringEvent,
  type BallEvent,
  type ScoringEvent,
  type MatchEventInput,
} from '@cricoraa/schema';

/**
 * Local-only demo match (no backend) that shows the engine working in the browser.
 * It auto-picks batters and bowlers so you can tap through a whole T10 match.
 * The real scorer (v0.1) asks the scorer for each choice and writes to the outbox.
 */
export const DEMO_CONDITIONS = getPreset('t10');

const squad = (prefix: string) => Array.from({ length: 11 }, (_, i) => `${prefix}${i + 1}`);
const HOME = squad('h');
const AWAY = squad('a');

export interface ScoredBall {
  innings: number;
  over: number;
  event: BallEvent;
}

interface Derived {
  state: MatchState;
  balls: ScoredBall[];
  error: string | null;
}

function tryApply(state: MatchState, input: MatchEventInput): MatchState | null {
  const r = applyEvent(state, parseScoringEvent(input));
  return r.ok ? r.value : null;
}

/** Add the non-ball events a scorer would normally choose: openers, new batters, bowlers. */
function autoFill(state: MatchState): MatchState {
  for (let guard = 0; guard < 10; guard += 1) {
    if (state.result) return state;
    const inn = state.innings.at(-1);
    if (!inn || (inn.closed !== null && state.innings.length < 2)) {
      const battingHome = !inn;
      const bat = battingHome ? HOME : AWAY;
      const bowl = battingHome ? AWAY : HOME;
      state = tryApply(state, {
        type: 'inningsStart',
        battingSide: battingHome ? 'home' : 'away',
        strikerId: bat[0]!,
        nonStrikerId: bat[1]!,
        bowlerId: bowl[0]!,
      })!;
      continue;
    }
    if (inn.closed !== null) return state;
    const squadBatting = inn.battingSide === 'home' ? HOME : AWAY;
    const squadBowling = inn.battingSide === 'home' ? AWAY : HOME;
    if (inn.strikerId === null || inn.nonStrikerId === null) {
      const next = squadBatting.find((p) => !inn.batters[p]);
      const filled = next ? tryApply(state, { type: 'batterIn', playerId: next }) : null;
      if (!filled) return state;
      state = filled;
      continue;
    }
    if (inn.bowlerId === null) {
      for (const p of squadBowling.slice(0, 6)) {
        const changed = tryApply(state, { type: 'bowlerChange', playerId: p });
        if (changed) {
          state = changed;
          break;
        }
      }
      continue;
    }
    return state;
  }
  return state;
}

function derive(inputs: readonly MatchEventInput[]): Derived {
  let state = autoFill(createMatch(DEMO_CONDITIONS));
  const balls: ScoredBall[] = [];
  for (const input of inputs) {
    const event: ScoringEvent = parseScoringEvent(input);
    const inn = state.innings.at(-1);
    const r = applyEvent(state, event);
    if (!r.ok) return { state, balls, error: r.error.message };
    if (event.type === 'ball' && inn) {
      balls.push({
        innings: state.innings.length - 1,
        over: Math.floor(inn.legalBalls / DEMO_CONDITIONS.ballsPerOver),
        event,
      });
    }
    state = autoFill(r.value);
  }
  return { state, balls, error: null };
}

export function useDemoMatch() {
  const [inputs, setInputs] = useState<MatchEventInput[]>([]);
  const [error, setError] = useState<string | null>(null);
  const derived = useMemo(() => derive(inputs), [inputs]);

  return {
    ...derived,
    error,
    score(input: MatchEventInput) {
      const attempt = derive([...inputs, input]);
      if (attempt.error) {
        setError(attempt.error);
        return;
      }
      setError(null);
      setInputs((prev) => [...prev, input]);
    },
    undo() {
      setError(null);
      setInputs((prev) => prev.slice(0, -1));
    },
    reset() {
      setError(null);
      setInputs([]);
    },
  };
}
