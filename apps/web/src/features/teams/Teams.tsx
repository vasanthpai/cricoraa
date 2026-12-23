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
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-wrap items-center justify-between gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <div className="relative flex flex-col gap-1">
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase">
            Teams
          </h1>
          <p className="text-panel-muted text-sm">
            Your squads, ready for any match or tournament.
          </p>
        </div>
        <a
          href="#new-team"
          className="bg-accent text-accent-ink cut font-display relative px-4 py-2 text-lg font-bold tracking-wide uppercase"
        >
          + New team
        </a>
      </header>
      <OfflineNotice />
      <div className={`${COLUMNS} lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]`}>
        {/* First on a phone, so a new scorer sees it straight away; beside the list on a computer. */}
        <div className="lg:order-last">
          <NewTeamForm ownerId={ownerId} />
        </div>
        <div className="flex flex-col gap-6">
          <section aria-label="Your teams" className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">Your teams</h2>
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
                      className="bg-surface border-line border-l-brand rounded-card flex items-center gap-3 border border-l-4 p-4"
                    >
                      <TeamBadge team={team} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-display truncate text-xl font-bold uppercase">
                          {team.name}
                        </span>
                        <span className="text-ink-muted text-sm">
                          {team.squadSize} {team.squadSize === 1 ? 'player' : 'players'}
                          {team.short_name && ` · ${team.short_name}`}
                        </span>
                      </span>
                      <span
                        className={`font-display shrink-0 px-2 py-0.5 text-xs font-bold tracking-wider uppercase ${
                          team.role === 'captain'
                            ? 'bg-brand text-brand-ink'
                            : 'bg-accent text-accent-ink'
                        }`}
                      >
                        {team.role === 'captain' ? 'Captain' : 'Owner'}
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
    <section aria-label="Teams you play for" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Teams you play for</h2>
      <ul className={CARD_GRID}>
        {shown.map((team) => (
          <li key={team.id}>
            <Link
              to={`/teams/${team.id}`}
              className="bg-surface border-line rounded-card flex items-center gap-3 border p-4"
            >
              <TeamBadge team={team} />
              <span className="font-display flex-1 truncate text-xl font-bold uppercase">
                {team.name}
              </span>
              <span className="text-brand font-display font-bold tracking-wide uppercase">
                Open
              </span>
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
      id="new-team"
      aria-label="New team"
      className="bg-surface border-line rounded-card flex scroll-mt-24 flex-col gap-3 border p-4"
      noValidate
    >
      <h2 className="text-lg font-bold">New team</h2>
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
