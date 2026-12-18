import { Link } from 'react-router';
import { CARD_GRID } from '../../components/page';
import { useMatchesToScore, useMyMatches } from './api';

const STATUS: Record<string, string> = {
  scheduled: 'Not started',
  live: 'Live',
  completed: 'Finished',
  abandoned: 'Abandoned',
};

/** Fixtures the organizer asked this user to score. Before the toss, they start it first. */
export function MatchesToScore({ userId }: { userId: string }) {
  const matches = useMatchesToScore(userId);
  if (!matches.data || matches.data.length === 0) return null;
  return (
    <section aria-label="Matches to score" className="flex flex-col gap-2">
      <h2 className="font-semibold">Matches to score</h2>
      <ul className="flex flex-col gap-2">
        {matches.data.map((match) => (
          <li key={match.id}>
            <Link
              to={
                match.toss === null && match.tournament_id
                  ? `/tournaments/${match.tournament_id}/fixtures/${match.id}/start`
                  : `/matches/${match.id}`
              }
              className="bg-surface border-line rounded-card flex items-center justify-between border p-4"
            >
              <span className="font-semibold">
                {match.home.short_name ?? match.home.name} v{' '}
                {match.away.short_name ?? match.away.name}
              </span>
              <span className="text-brand text-sm font-semibold">
                {match.toss === null ? 'Start' : 'Score'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecentMatches({ userId }: { userId: string }) {
  const matches = useMyMatches(userId);
  if (!matches.data || matches.data.length === 0) return null;

  return (
    <section aria-label="Your matches" className="flex flex-col gap-2">
      <h2 className="font-semibold">Your matches</h2>
      <ul className={CARD_GRID}>
        {matches.data.map((match) => (
          <li key={match.id}>
            <Link
              to={`/matches/${match.id}`}
              className="bg-surface border-line rounded-card flex items-center justify-between border p-4"
            >
              <span className="font-semibold">
                {match.home.short_name ?? match.home.name} v{' '}
                {match.away.short_name ?? match.away.name}
              </span>
              <span className="text-ink-muted text-sm">{STATUS[match.status] ?? match.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
