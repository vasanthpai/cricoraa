import { Link } from 'react-router';
import { useMatchesToScore, useMyMatches } from './api';

const STATUS: Record<string, string> = {
  scheduled: 'Not started',
  live: 'Live',
  completed: 'Finished',
  abandoned: 'Abandoned',
};
const STATUS_TONE: Record<string, string> = {
  live: 'border-wicket text-wicket border',
  completed: 'bg-brand text-brand-ink',
};

/** "23 Dec": when the match was made. */
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

const LIST = 'bg-surface border-line rounded-card divide-line divide-y border';
const ROW = 'flex items-center gap-4 px-4 py-3';

/** Fixtures the organizer asked this user to score. Before the toss, they start it first. */
export function MatchesToScore({ userId }: { userId: string }) {
  const matches = useMatchesToScore(userId);
  if (!matches.data || matches.data.length === 0) return null;
  return (
    <section aria-label="Matches to score" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Matches to score</h2>
      <ul className={LIST}>
        {matches.data.map((match) => (
          <li key={match.id}>
            <Link
              to={
                match.toss === null && match.tournament_id
                  ? `/tournaments/${match.tournament_id}/fixtures/${match.id}/start`
                  : `/matches/${match.id}`
              }
              className={ROW}
            >
              <span className="flex-1 font-semibold">
                {match.home.short_name ?? match.home.name} v{' '}
                {match.away.short_name ?? match.away.name}
              </span>
              <span className="text-brand font-display font-bold tracking-wide uppercase">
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
    <section aria-label="Your matches" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Your matches</h2>
        <Link to="/matches" className="text-brand font-display font-bold tracking-wide uppercase">
          See all
        </Link>
      </div>
      <ul className={LIST}>
        {matches.data.map((match) => (
          <li key={match.id}>
            <Link to={`/matches/${match.id}`} className={ROW}>
              <span className="text-ink-muted font-display w-14 shrink-0 text-sm font-bold uppercase">
                {shortDate(match.created_at)}
              </span>
              <span className="flex-1 font-semibold">
                {match.home.short_name ?? match.home.name} v{' '}
                {match.away.short_name ?? match.away.name}
              </span>
              <span
                className={`font-display shrink-0 px-2 py-0.5 text-xs font-bold tracking-wider uppercase ${
                  STATUS_TONE[match.status] ?? 'bg-surface-muted text-ink-muted'
                }`}
              >
                {STATUS[match.status] ?? match.status}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
