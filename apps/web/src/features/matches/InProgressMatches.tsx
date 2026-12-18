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
    <section aria-label="In progress on this device" className="flex flex-col gap-2">
      <h2 className="font-semibold">In progress on this device</h2>
      {matches.map((m) => (
        <Link
          key={m.matchId}
          to={`/matches/${m.matchId}/score`}
          className="bg-surface border-brand rounded-card flex items-center justify-between gap-3 border-2 p-3"
        >
          <span className="flex flex-col">
            <span className="font-semibold">{m.title}</span>
            <span className="font-score text-score text-sm">{m.score}</span>
          </span>
          <span className="text-brand shrink-0 font-semibold">Continue scoring →</span>
        </Link>
      ))}
    </section>
  );
}
