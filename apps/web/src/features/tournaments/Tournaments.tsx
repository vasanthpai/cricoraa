import { Link } from 'react-router';
import { CARD_GRID, PAGE } from '../../components/page';
import { useAuth } from '../auth/auth-context';
import { useMyTournaments } from './api';
import { TournamentCard } from './TournamentCard';

export function Tournaments() {
  const auth = useAuth();
  if (auth.status !== 'signedIn') return null;
  return <TournamentsFor ownerId={auth.user.id} />;
}

function TournamentsFor({ ownerId }: { ownerId: string }) {
  const tournaments = useMyTournaments(ownerId);

  return (
    <main className={PAGE}>
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-bold">Tournaments</h1>
        <Link
          to="/tournaments/new"
          className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
        >
          New tournament
        </Link>
      </div>
      <section aria-label="Your tournaments" className="flex flex-col gap-2">
        {tournaments.isPending && <p className="text-ink-muted">Loading tournaments…</p>}
        {tournaments.isError && !tournaments.data && (
          <p role="alert" className="text-wicket">
            Couldn’t load your tournaments. Check your connection.
          </p>
        )}
        {tournaments.data?.length === 0 && (
          <p className="text-ink-muted">
            No tournaments yet. Create one to set up teams, squads and fixtures.
          </p>
        )}
        {tournaments.data && tournaments.data.length > 0 && (
          <ul className={`${CARD_GRID} lg:grid-cols-3`}>
            {tournaments.data.map((t) => (
              <li key={t.id}>
                <TournamentCard tournament={t} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
