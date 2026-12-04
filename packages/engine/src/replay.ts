import type { MatchEvent, PlayingConditions, ScoringEvent } from '@cricoraa/schema';
import { applyEvent, createMatch } from './apply-event';
import { fail, ok, type EngineResult, type MatchState } from './types';

/**
 * Resolve `undo` and `correction` events into the events in effect. Each scoring event or
 * correction is one step: `undo` reverses the latest step, so an undo straight after a
 * correction brings back the events it replaced.
 */
export function resolveEvents(events: readonly MatchEvent[]): EngineResult<ScoringEvent[]> {
  const list: ScoringEvent[] = [];
  const steps: { added: number; removed: ScoringEvent[] }[] = [];
  for (const e of events) {
    if (e.type === 'undo') {
      const step = steps.pop();
      if (step) list.splice(list.length - step.added, step.added, ...step.removed);
    } else if (e.type === 'correction') {
      if (e.from >= list.length) {
        return fail(
          'correctionOutOfRange',
          `Cannot correct event ${e.from}: the match has ${list.length} events.`,
        );
      }
      const removed = list.splice(e.from);
      list.push(...e.events);
      steps.push({ added: e.events.length, removed });
    } else {
      list.push(e);
      steps.push({ added: 1, removed: [] });
    }
  }
  return ok(list);
}

/** The events in effect after undos and corrections; throws on an invalid correction. */
export function effectiveEvents(events: readonly MatchEvent[]): ScoringEvent[] {
  const r = resolveEvents(events);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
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
  const resolved = resolveEvents(events);
  if (!resolved.ok) return resolved;
  for (const [i, e] of resolved.value.entries()) {
    const r = applyEvent(state, e);
    if (!r.ok) return { ok: false, error: { ...r.error, eventIndex: i } };
    state = r.value;
  }
  return ok(state);
}
