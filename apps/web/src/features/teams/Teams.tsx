import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { CARD_GRID, COLUMNS, PAGE } from '../../components/page';
import { TeamBadge } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { saveErrorMessage, useCreateTeam, useMyTeams } from './api';
import { useTeamsIPlayFor } from './invites';
import { FormError, OfflineNotice, PrimaryButton, TextField } from './fields';
import { SHORT_NAME_MAX, suggestShortName, validateTeam } from './team-form';

export function Teams() {
  const auth = useAuth();
  if (auth.status !== 'signedIn') return null;
  return <TeamsFor ownerId={auth.user.id} />;
}

function TeamsFor({ ownerId }: { ownerId: string }) {
  const teams = useMyTeams(ownerId);

  return (
    <main className={PAGE}>
      <h1 className="text-2xl font-bold">Teams</h1>
      <OfflineNotice />
      <div className={`${COLUMNS} lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`}>
        <NewTeamForm ownerId={ownerId} />
        <div className="flex flex-col gap-6">
          <section aria-label="Your teams" className="flex flex-col gap-2">
            {teams.isPending && <p className="text-ink-muted">Loading teams…</p>}
            {teams.isError && !teams.data && (
              <p role="alert" className="text-wicket">
                Couldn’t load your teams. Check your connection.
              </p>
            )}
            {teams.data?.length === 0 && (
              <p className="text-ink-muted">No teams yet. Add the first one with the form.</p>
            )}
            {teams.data && teams.data.length > 0 && (
              <ul className={CARD_GRID}>
                {teams.data.map((team) => (
                  <li key={team.id}>
                    <Link
                      to={`/teams/${team.id}`}
                      className="bg-surface border-line rounded-card flex items-center justify-between gap-3 border p-4"
                    >
                      <span className="flex min-w-0 items-center gap-3 font-semibold">
                        <TeamBadge team={team} />
                        <span>
                          {team.name}
                          {team.short_name && (
                            <span className="text-ink-muted ml-2 text-sm">{team.short_name}</span>
                          )}
                        </span>
                      </span>
                      <span className="text-ink-muted shrink-0 text-right text-sm">
                        {team.role === 'captain' && <span className="block">Captain</span>}
                        {team.squadSize} {team.squadSize === 1 ? 'player' : 'players'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <PlaysFor userId={ownerId} managed={new Set(teams.data?.map((team) => team.id))} />
        </div>
      </div>
    </main>
  );
}

/** Teams the user joined through an invite link (the ones they manage are listed above). */
function PlaysFor({ userId, managed }: { userId: string; managed: Set<string> }) {
  const teams = useTeamsIPlayFor(userId);
  const shown = teams.data?.filter((team) => !managed.has(team.id)) ?? [];
  if (shown.length === 0) return null;
  return (
    <section aria-label="Teams you play for" className="flex flex-col gap-2">
      <h2 className="font-semibold">Teams you play for</h2>
      <ul className={CARD_GRID}>
        {shown.map((team) => (
          <li key={team.id}>
            <Link
              to={`/teams/${team.id}`}
              className="bg-surface border-line rounded-card flex items-center gap-3 border p-4 font-semibold"
            >
              <TeamBadge team={team} />
              {team.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NewTeamForm({ ownerId }: { ownerId: string }) {
  const online = useOnline();
  const navigate = useNavigate();
  const createTeam = useCreateTeam(ownerId);
  const [name, setName] = useState('');
  // The short name follows the team name until the scorer types their own.
  const [shortName, setShortName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const team = validateTeam({ name, shortName: shortName ?? suggestShortName(name) });
    if (!team.ok) return setError(team.error);
    setError(null);
    createTeam.mutate(team.value, {
      onSuccess: (created) => void navigate(`/teams/${created.id}`),
      onError: () => setError(saveErrorMessage()),
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-label="New team"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
      noValidate
    >
      <h2 className="font-semibold">New team</h2>
      <TextField
        label="Team name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        autoComplete="off"
      />
      <TextField
        label="Short name"
        value={shortName ?? suggestShortName(name)}
        onChange={(event) => setShortName(event.target.value.toUpperCase())}
        maxLength={SHORT_NAME_MAX}
        autoComplete="off"
      />
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || createTeam.isPending}>
        {createTeam.isPending ? 'Adding…' : 'Add team'}
      </PrimaryButton>
    </form>
  );
}
