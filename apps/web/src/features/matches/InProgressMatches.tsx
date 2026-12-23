import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { db, loadEvents, matchIdsOnPhone } from '../../lib/outbox';
import type { MatchDetails } from './api';
import { inProgress, type InProgressMatch } from './in-progress';

/** Matches scored on this phone without a result yet: the way back after a restart. */
export function InProgressMatches() {
  const [matches, setMatches] = useState<InProgressMatch[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found: InProgressMatch[] = [];
      for (const matchId of await matchIdsOnPhone()) {
        const cached = await db.matches.get(matchId);
        if (!cached) continue;
        const summary = inProgress(
          matchId,
          cached.match as MatchDetails,
          await loadEvents(matchId),
        );
        if (summary) found.push(summary);
      }
      if (!cancelled) setMatches(found);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (matches.length === 0) return null;
  return (
    <section aria-label="In progress on this device" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Carry on scoring</h2>
      {matches.map((m) => (
        <Link
          key={m.matchId}
          to={`/matches/${m.matchId}/score`}
          className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-3 overflow-hidden"
        >
          <span
            aria-hidden="true"
            className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-40 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
          />
          <span className="relative flex flex-col gap-1">
            <span className="font-display text-xl font-bold uppercase">{m.title}</span>
            <span className="font-score text-panel-score text-2xl font-bold">{m.score}</span>
          </span>
          <span className="relative flex flex-wrap items-center justify-between gap-3">
            <span className="text-panel-muted text-sm">Saved on this phone</span>
            <span className="bg-brand text-brand-ink cut font-display px-4 py-2 font-bold tracking-wide uppercase">
              Continue scoring
            </span>
          </span>
        </Link>
      ))}
    </section>
  );
}
