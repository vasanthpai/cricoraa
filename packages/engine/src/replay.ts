import type { MatchEvent, PlayingConditions } from '@cricoraa/schema';
import { applyEvent, createMatch } from './apply-event';
import { ok, type EngineResult, type MatchState } from './types';

/** Resolve `undo` events: each one voids the previous effective event. */
export function effectiveEvents(events: readonly MatchEvent[]): MatchEvent[] {
  const stack: MatchEvent[] = [];
  for (const e of events) {
    if (e.type === 'undo') stack.pop();
    else stack.push(e);
  }
  return stack;
}

/**
 * The match state is a pure function of the rules and the event log.
 * Used identically on the scorer's phone (offline) and on the server (validation).
 */
export function replay(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
): EngineResult<MatchState> {
  let state = createMatch(conditions);
  const list = effectiveEvents(events);
  for (const [i, e] of list.entries()) {
    const r = applyEvent(state, e);
    if (!r.ok) return { ok: false, error: { ...r.error, eventIndex: i } };
    state = r.value;
  }
  return ok(state);
}
