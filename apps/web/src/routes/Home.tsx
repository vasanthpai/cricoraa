import { Link } from 'react-router';
import { CARD_GRID, COLUMNS, PAGE } from '../components/page';
import { env } from '../lib/env';
import { useAuth } from '../features/auth/auth-context';
import { displayName } from '../features/auth/stored-session';
import { InProgressMatches } from '../features/matches/InProgressMatches';
import { MatchesToScore, RecentMatches } from '../features/matches/RecentMatches';
import { useMyTournaments } from '../features/tournaments/api';
import { TournamentCard } from '../features/tournaments/TournamentCard';
import { DESKTOP, useMediaQuery } from '../lib/use-media-query';

/** Signed out: what Cricoraa is and the way in. Signed in: a dashboard (ADR 0020). */
export function Home() {
  const auth = useAuth();
  if (auth.status === 'signedIn') {
    return <Dashboard userId={auth.user.id} name={displayName(auth.user)} />;
  }
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6 lg:min-h-dvh lg:justify-center">
      <div>
        <h1 className="text-brand text-3xl font-bold">Cricoraa</h1>
        <p className="text-ink-muted mt-1">
          Score matches and run cricket tournaments — even offline.
        </p>
      </div>
      {auth.status === 'signedOut' && (
        <Link
          to="/sign-in"
          className="bg-brand text-brand-ink rounded-button cut px-4 py-3 text-center font-semibold"
        >
          Sign in
        </Link>
      )}
      <DemoLink />
      <Environment />
    </main>
  );
}

/** What to do now on the left, the user's matches and tournaments on the right. */
function Dashboard({ userId, name }: { userId: string; name: string }) {
  const desktop = useMediaQuery(DESKTOP);
  return (
    <main className={PAGE}>
      <div>
        <h1 className="text-brand text-3xl font-bold">Cricoraa</h1>
        <p className="text-ink-muted mt-1">Hi {name}.</p>
      </div>
      <div className={`${COLUMNS} lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`}>
        <div className="flex flex-col gap-6">
          <InProgressMatches />
          <Link
            to="/matches/new"
            className="bg-brand text-brand-ink rounded-button cut px-4 py-3 text-center font-semibold"
          >
            New match
          </Link>
          <MatchesToScore userId={userId} />
          {desktop && <DemoLink />}
        </div>
        <div className="flex flex-col gap-6">
          <RecentMatches userId={userId} />
          {/* Phones have Tournaments one tap away in the bottom navigation. */}
          {desktop ? <MyTournaments userId={userId} /> : <DemoLink />}
        </div>
      </div>
      <Environment />
    </main>
  );
}

const SHOWN = 4;

function MyTournaments({ userId }: { userId: string }) {
  const tournaments = useMyTournaments(userId);
  if (!tournaments.data) return null;
  return (
    <section aria-label="Your tournaments" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Your tournaments</h2>
        <Link
          to={tournaments.data.length > 0 ? '/tournaments' : '/tournaments/new'}
          className="text-brand text-sm font-semibold"
        >
          {tournaments.data.length > 0 ? 'See all' : 'Create one'}
        </Link>
      </div>
      {tournaments.data.length === 0 ? (
        <p className="text-ink-muted">Run a league or a cup: teams, fixtures and the table.</p>
      ) : (
        <ul className={CARD_GRID}>
          {tournaments.data.slice(0, SHOWN).map((t) => (
            <li key={t.id}>
              <TournamentCard tournament={t} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DemoLink() {
  return (
    <Link
      to="/demo"
      className="bg-surface border-line text-ink rounded-button border px-4 py-3 text-center font-semibold"
    >
      Try the demo scorer
    </Link>
  );
}

function Environment() {
  if (env.appEnv === 'production') return null;
  return <p className="text-ink-muted text-center text-xs">Environment: {env.appEnv}</p>;
}
