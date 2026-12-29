import type { MatchEvent, PlayingConditions } from '@cricoraa/schema';
import { useEffect, useRef, useState } from 'react';
import type { Roster } from '../scoring/session';
import { durationOf, newMoments, type Moment } from './overlay';

/** One banner or card at a time, in order, each for its own time on screen. */
export function useMoment(
  conditions: PlayingConditions,
  shown: MatchEvent[],
  roster: Roster,
): Moment | null {
  const [queue, setQueue] = useState<Moment[]>([]);
  // How far the effective events have been announced; null until the first look.
  const announced = useRef<number | null>(null);

  useEffect(() => {
    const r = newMoments(conditions, shown, roster, announced.current ?? Number.MAX_SAFE_INTEGER);
    announced.current = r.resolvedLength;
    // A burst (a delay catching up, a reconnect) keeps only the latest few.
    if (r.moments.length > 0) setQueue((q) => [...q, ...r.moments].slice(-4));
  }, [conditions, shown, roster]);

  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), durationOf(current));
    return () => clearTimeout(timer);
  }, [current]);
  return current;
}
