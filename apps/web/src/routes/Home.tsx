import { Link, useSearchParams } from 'react-router';
import { CARD_GRID, COLUMNS, PAGE } from '../components/page';
import { env } from '../lib/env';
import { useAuth } from '../features/auth/auth-context';
import { displayName } from '../features/auth/stored-session';
import { InProgressMatches } from '../features/matches/InProgressMatches';
import { MatchesToScore, RecentMatches } from '../features/matches/RecentMatches';
import { useMyTournaments } from '../features/tournaments/api';
import { TournamentCard } from '../features/tournaments/TournamentCard';
import { OrganizerHome } from '../features/home/OrganizerHome';
import { isHomeLayout, useHomeLayout } from '../lib/site-settings';
import { DESKTOP, useMediaQuery } from '../lib/use-media-query';

/** Signed out: what Cricoraa is and the way in. Signed in: a dashboard (ADR 0020). */
export function Home() {
  const auth = useAuth();
  if (auth.status === 'signedIn') {
    return <Dashboard userId={auth.user.id} name={displayName(auth.user)} />;
  }
  return <VisitorHome />;
}

/**
 * The home page the admin chose in Site (ADR 0026); `?home=` previews another one. The phone
 * tour (`tour`) is still being built, so it shows the first home page meanwhile.
 */
function VisitorHome() {
  const [params] = useSearchParams();
  const chosen = useHomeLayout();
  const preview = params.get('home');
  const layout = isHomeLayout(preview) ? preview : chosen;
  if (layout === 'organizer') return <OrganizerHome />;
  return <FirstHome />;
}

function FirstHome() {
  const auth = useAuth();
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
  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  return (
    <main className={PAGE}>
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-wrap items-end justify-between gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <div className="relative flex flex-col gap-2">
          <p className="bg-accent text-accent-ink font-display self-start px-2 py-0.5 text-sm font-bold tracking-wider uppercase">
            {today}
          </p>
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
            Hi {name.split(' ')[0]}
          </h1>
          <p className="text-panel-muted text-sm">
            Your scoring, your matches and your tournaments.
          </p>
        </div>
        <div className="relative flex flex-wrap gap-3">
          <Link
            to="/matches/new"
            className="bg-accent text-accent-ink cut font-display px-4 py-2 text-lg font-bold tracking-wide uppercase"
          >
            <span aria-hidden="true">+ </span>New match
          </Link>
          <Link
            to="/tournaments/new"
            className="border-panel-ink font-display border-2 px-4 py-1.5 text-lg font-bold tracking-wide uppercase"
          >
            New tournament
          </Link>
        </div>
      </header>
      <div className={`${COLUMNS} lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`}>
        <div className="flex flex-col gap-6">
          <InProgressMatches />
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
    <section aria-label="Your tournaments" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Your tournaments</h2>
        <Link
          to={tournaments.data.length > 0 ? '/tournaments' : '/tournaments/new'}
          className="text-brand font-display font-bold tracking-wide uppercase"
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
      className="border-line rounded-card flex items-center gap-4 border-2 border-dashed p-4"
    >
      <span
        aria-hidden="true"
        className="bg-brand text-brand-ink cut flex size-11 shrink-0 items-center justify-center text-lg"
      >
        ▶
      </span>
      <span className="flex flex-col">
        <span className="font-display text-lg font-bold uppercase">Try the demo scorer</span>
        <span className="text-ink-muted text-sm">Tap through a match without saving anything.</span>
      </span>
    </Link>
  );
}

function Environment() {
  if (env.appEnv === 'production') return null;
  return <p className="text-ink-muted text-center text-xs">Environment: {env.appEnv}</p>;
}
