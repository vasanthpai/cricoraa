import { Link } from 'react-router';
import { imageUrl } from '../../lib/images';
import { useAuth } from '../auth/auth-context';
import { useMyTournaments } from './api';
import { datesText, STATUS_LABEL } from './labels';

export function Tournaments() {
  const auth = useAuth();
  if (auth.status !== 'signedIn') return null;
  return <TournamentsFor ownerId={auth.user.id} />;
}

function TournamentsFor({ ownerId }: { ownerId: string }) {
  const tournaments = useMyTournaments(ownerId);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <h1 className="text-2xl font-bold">Tournaments</h1>
      <Link
        to="/tournaments/new"
        className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
      >
        New tournament
      </Link>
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
          <ul className="flex flex-col gap-2">
            {tournaments.data.map((t) => (
              <li key={t.id}>
                <Link
                  to={`/tournaments/${t.id}`}
                  className="bg-surface border-line rounded-card flex flex-col gap-1 border p-4"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-3 font-semibold">
                      {t.logo_path && (
                        <img
                          src={imageUrl(t.logo_path)}
                          alt=""
                          loading="lazy"
                          className="size-8 shrink-0 object-contain"
                        />
                      )}
                      {t.name}
                    </span>
                    <span className="text-ink-muted text-sm">{STATUS_LABEL[t.status]}</span>
                  </span>
                  <span className="text-ink-muted text-sm">
                    {t.teamCount} {t.teamCount === 1 ? 'team' : 'teams'}
                    {datesText(t.starts_on, t.ends_on) && ` · ${datesText(t.starts_on, t.ends_on)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
