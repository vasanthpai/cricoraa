import { Link, useParams } from 'react-router';
import { PAGE } from '../../components/page';
import { useAuth } from '../auth/auth-context';
import { usePublicTournament } from './api';
import { TournamentView } from './TournamentPage';

/** The public tournament page: no sign-in, read-only, updated as matches are scored. */
export function PublicTournament() {
  const { slug = '' } = useParams();
  const auth = useAuth();
  const tournament = usePublicTournament(slug);

  if (tournament.isPending) {
    return <p className="text-ink-muted mx-auto max-w-md p-6">Loading tournament…</p>;
  }
  if (!tournament.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">
          {tournament.isError ? 'Couldn’t load this tournament' : 'This tournament isn’t public'}
        </h1>
        <p className="text-ink-muted">
          {tournament.isError
            ? 'Check your connection and try again.'
            : 'The link may be wrong, or the organizer made it private.'}
        </p>
        <Link to="/" className="text-brand font-semibold">
          Go to Cricoraa
        </Link>
      </main>
    );
  }
  const t = tournament.data;
  return (
    <main className={`${PAGE} min-h-dvh`}>
      <TournamentView tournament={t} isOwner={false}>
        {auth.status === 'signedIn' && auth.user.id === t.owner_id && (
          <Link to={`/tournaments/${t.id}`} className="text-brand font-semibold">
            Manage this tournament
          </Link>
        )}
      </TournamentView>
      <p className="text-ink-muted text-center text-xs">
        Run on{' '}
        <Link to="/" className="text-brand font-semibold">
          Cricoraa
        </Link>
      </p>
    </main>
  );
}
