import { Link } from 'react-router';
import { env } from '../lib/env';
import { useAuth } from '../features/auth/auth-context';
import { displayName } from '../features/auth/stored-session';
import { InProgressMatches } from '../features/matches/InProgressMatches';
import { MatchesToScore, RecentMatches } from '../features/matches/RecentMatches';

export function Home() {
  const auth = useAuth();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <div>
        <h1 className="text-brand text-3xl font-bold">Cricoraa</h1>
        <p className="text-ink-muted mt-1">
          {auth.status === 'signedIn'
            ? `Hi ${displayName(auth.user)}.`
            : 'Score matches and run cricket tournaments — even offline.'}
        </p>
      </div>
      {auth.status === 'signedIn' && (
        <>
          <InProgressMatches />
          <Link
            to="/matches/new"
            className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
          >
            New match
          </Link>
          <MatchesToScore userId={auth.user.id} />
          <RecentMatches userId={auth.user.id} />
        </>
      )}
      {auth.status === 'signedOut' && (
        <Link
          to="/sign-in"
          className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
        >
          Sign in
        </Link>
      )}
      <Link
        to="/demo"
        className="bg-surface border-line text-ink rounded-button border px-4 py-3 text-center font-semibold"
      >
        Try the demo scorer
      </Link>
      {env.appEnv !== 'production' && (
        <p className="text-ink-muted text-center text-xs">Environment: {env.appEnv}</p>
      )}
    </main>
  );
}
