import { Link } from 'react-router';
import { useMyMatches } from './api';

const STATUS: Record<string, string> = {
  scheduled: 'Not started',
  live: 'Live',
  completed: 'Finished',
  abandoned: 'Abandoned',
};

export function RecentMatches({ userId }: { userId: string }) {
  const matches = useMyMatches(userId);
  if (!matches.data || matches.data.length === 0) return null;

  return (
    <section aria-label="Your matches" className="flex flex-col gap-2">
      <h2 className="font-semibold">Your matches</h2>
      <ul className="flex flex-col gap-2">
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
