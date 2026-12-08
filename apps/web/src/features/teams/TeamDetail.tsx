import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import {
  saveErrorMessage,
  useAddPlayer,
  useRemoveFromSquad,
  useTeam,
  useUpdatePlayer,
  useUpdateTeam,
  type Player,
  type Team,
} from './api';
import { FormError, OfflineNotice, PrimaryButton, TextField } from './fields';
import { SHORT_NAME_MAX, validatePlayer, validateTeam } from './team-form';

export function TeamDetail() {
  const { teamId = '' } = useParams();
  const auth = useAuth();
  const team = useTeam(teamId);
  const userId = auth.status === 'signedIn' ? auth.user.id : null;

  if (team.isPending) return <p className="text-ink-muted p-6">Loading team…</p>;
  if (!team.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <p role="alert" className="text-wicket">
          {team.isError ? 'Couldn’t load this team. Check your connection.' : 'Team not found.'}
        </p>
        <Link to="/teams" className="text-brand font-semibold">
          Back to teams
        </Link>
      </main>
    );
  }

  const canEdit = team.data.owner_id === userId;
  const { squad, ...details } = team.data;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <Link to="/teams" className="text-brand text-sm font-semibold">
        ← Teams
      </Link>
      <TeamHeader team={details} canEdit={canEdit} />
      {canEdit && <OfflineNotice />}
      <section aria-label="Squad" className="flex flex-col gap-3">
        <h2 className="font-semibold">
          Squad <span className="text-ink-muted font-normal">({squad.length})</span>
        </h2>
        {squad.length === 0 && <p className="text-ink-muted">No players yet.</p>}
        <ul className="flex flex-col gap-2">
          {squad.map((player) => (
            <SquadRow key={player.id} teamId={teamId} player={player} canEdit={canEdit} />
          ))}
        </ul>
        {canEdit && <AddPlayerForm teamId={teamId} />}
      </section>
    </main>
  );
}

function TeamHeader({ team, canEdit }: { team: Team; canEdit: boolean }) {
  const online = useOnline();
  const updateTeam = useUpdateTeam(team.id);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(team.name);
  const [shortName, setShortName] = useState(team.short_name ?? '');
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <header className="flex items-start justify-between gap-4">
        <h1 className="text-2xl font-bold">
          {team.name}
          {team.short_name && (
            <span className="text-ink-muted ml-2 text-base">{team.short_name}</span>
          )}
        </h1>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setName(team.name);
              setShortName(team.short_name ?? '');
              setEditing(true);
            }}
            disabled={!online}
            className="text-brand font-semibold disabled:opacity-60"
          >
            Rename
          </button>
        )}
      </header>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = validateTeam({ name, shortName });
    if (!result.ok) return setError(result.error);
    setError(null);
    updateTeam.mutate(result.value, {
      onSuccess: () => setEditing(false),
      onError: () => setError(saveErrorMessage()),
    });
  };

  return (
    <form onSubmit={submit} aria-label="Rename team" className="flex flex-col gap-3" noValidate>
      <TextField label="Team name" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField
        label="Short name"
        value={shortName}
        onChange={(e) => setShortName(e.target.value.toUpperCase())}
        maxLength={SHORT_NAME_MAX}
      />
      <FormError message={error} />
      <div className="flex gap-3">
        <PrimaryButton type="submit" disabled={!online || updateTeam.isPending}>
          Save
        </PrimaryButton>
        <button type="button" onClick={() => setEditing(false)} className="px-4 font-semibold">
          Cancel
        </button>
      </div>
    </form>
  );
}

function SquadRow({
  teamId,
  player,
  canEdit,
}: {
  teamId: string;
  player: Player;
  canEdit: boolean;
}) {
  const online = useOnline();
  const updatePlayer = useUpdatePlayer(teamId);
  const removeFromSquad = useRemoveFromSquad(teamId);
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [name, setName] = useState(player.name);
  const [nickname, setNickname] = useState(player.nickname ?? '');
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      const result = validatePlayer({ name, nickname });
      if (!result.ok) return setError(result.error);
      setError(null);
      updatePlayer.mutate(
        { id: player.id, ...result.value },
        {
          onSuccess: () => setEditing(false),
          onError: () => setError(saveErrorMessage()),
        },
      );
    };
    return (
      <li className="bg-surface border-line rounded-card border p-4">
        <form
          onSubmit={submit}
          aria-label={`Edit ${player.name}`}
          className="flex flex-col gap-3"
          noValidate
        >
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField
            label="Nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
          <FormError message={error} />
          <div className="flex gap-3">
            <PrimaryButton type="submit" disabled={!online || updatePlayer.isPending}>
              Save
            </PrimaryButton>
            <button type="button" onClick={() => setEditing(false)} className="px-4 font-semibold">
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="bg-surface border-line rounded-card flex items-center justify-between gap-3 border p-4">
      <span>
        <span className="font-semibold">{player.name}</span>
        {player.nickname && <span className="text-ink-muted ml-2">“{player.nickname}”</span>}
      </span>
      {canEdit && (
        <span className="flex shrink-0 gap-4 text-sm font-semibold">
          {confirmRemove ? (
            <>
              <button
                type="button"
                onClick={() =>
                  removeFromSquad.mutate(player.id, {
                    onError: () => setError(saveErrorMessage()),
                  })
                }
                disabled={!online || removeFromSquad.isPending}
                className="text-wicket disabled:opacity-60"
              >
                Remove {player.name}?
              </button>
              <button type="button" onClick={() => setConfirmRemove(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setName(player.name);
                  setNickname(player.nickname ?? '');
                  setEditing(true);
                }}
                disabled={!online}
                aria-label={`Edit ${player.name}`}
                className="text-brand disabled:opacity-60"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                disabled={!online}
                aria-label={`Remove ${player.name}`}
                className="text-ink-muted disabled:opacity-60"
              >
                Remove
              </button>
            </>
          )}
        </span>
      )}
      <FormError message={error} />
    </li>
  );
}

function AddPlayerForm({ teamId }: { teamId: string }) {
  const online = useOnline();
  const addPlayer = useAddPlayer(teamId);
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = validatePlayer({ name, nickname });
    if (!result.ok) return setError(result.error);
    setError(null);
    addPlayer.mutate(result.value, {
      // Clear and stay on the name field, so a whole squad can be typed in one go.
      onSuccess: () => {
        setName('');
        setNickname('');
        nameInput.current?.focus();
      },
      onError: () => setError(saveErrorMessage()),
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Add player"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
      noValidate
    >
      <TextField
        ref={nameInput}
        label="Player name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
      />
      <TextField
        label="Nickname (optional)"
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        autoComplete="off"
      />
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || addPlayer.isPending}>
        {addPlayer.isPending ? 'Adding…' : 'Add player'}
      </PrimaryButton>
    </form>
  );
}
