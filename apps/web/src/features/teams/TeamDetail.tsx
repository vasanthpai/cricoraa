import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { COLUMNS, PAGE } from '../../components/page';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import {
  managesTeam,
  saveErrorMessage,
  useAddPlayer,
  useSetPastPlayer,
  useTeam,
  useTeamTournaments,
  useUpdatePlayer,
  type Player,
  type TeamWithSquad,
} from './api';
import { FormError, OfflineNotice, PrimaryButton, SelectField, TextField } from './fields';
import { squadRowAccess, useUnlinkPlayer } from './invites';
import { HandOver } from './HandOver';
import { SquadInvite } from './SquadInvite';
import {
  BATTING_STYLES,
  BOWLING_STYLES,
  PLAYER_ROLES,
  playerDetailsText,
  validatePlayer,
  validatePlayerDetails,
} from './team-form';
import { TeamHeader } from './TeamHeader';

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

  // Managers are the owner and the captain's account; only the owner chooses the captain.
  const isOwner = team.data.owner_id === userId;
  const canEdit = managesTeam(team.data, userId);
  const { squad, captainId } = team.data;
  const playsHere = squad.some((player) => userId !== null && player.profile_id === userId);
  const role = isOwner ? 'You own this team' : canEdit ? 'You captain this team' : null;

  return (
    <main className={PAGE}>
      <Link to="/teams" className="text-brand text-sm font-semibold">
        ← Teams
      </Link>
      <TeamHeader team={team.data} canEdit={canEdit} isOwner={isOwner} role={role} />
      {(canEdit || playsHere) && <OfflineNotice />}
      <div className={`${COLUMNS} lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`}>
        <section aria-label="Squad" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              Squad <span className="text-ink-muted font-normal">({squad.length})</span>
            </h2>
            {canEdit && (
              <a
                href="#new-player"
                className="text-brand font-display font-bold tracking-wide uppercase"
              >
                + Add player
              </a>
            )}
          </div>
          {squad.length === 0 && <p className="text-ink-muted">No players yet.</p>}
          <ul className="bg-surface border-line rounded-card divide-line divide-y border empty:hidden">
            {squad.map((player) => (
              <SquadRow
                key={player.id}
                teamId={teamId}
                player={player}
                isCaptain={player.id === captainId}
                access={squadRowAccess(player, userId, canEdit)}
              />
            ))}
          </ul>
          {team.data.pastPlayers.length > 0 && (
            <PastPlayers teamId={teamId} players={team.data.pastPlayers} canEdit={canEdit} />
          )}
        </section>
        <div className="flex flex-col gap-6">
          {canEdit && <AddPlayerForm teamId={teamId} />}
          {canEdit && <SquadInvite teamId={teamId} teamName={team.data.name} />}
          {canEdit && <TeamTournaments teamId={teamId} />}
          {isOwner && <HandOver teamId={teamId} teamName={team.data.name} />}
        </div>
      </div>
    </main>
  );
}

/**
 * Players who left: kept so the team remembers them, never picked for a match or a tournament.
 * Folded away, so the squad above stays the list that matters.
 */
function PastPlayers({
  teamId,
  players,
  canEdit,
}: {
  teamId: string;
  players: TeamWithSquad['pastPlayers'];
  canEdit: boolean;
}) {
  const online = useOnline();
  const setPast = useSetPastPlayer(teamId);
  const [error, setError] = useState<string | null>(null);
  return (
    <details>
      <summary className="text-ink-muted cursor-pointer font-semibold">
        Past players ({players.length})
      </summary>
      <ul
        aria-label="Past players"
        className="bg-surface border-line rounded-card divide-line mt-2 divide-y border"
      >
        {players.map((player) => (
          <li
            key={player.id}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <span>
              <Link to={`/p/${player.id}`} className="font-semibold">
                {player.name}
              </Link>
              <span className="text-ink-muted block text-sm">Left {leftText(player.leftAt)}</span>
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPast.mutate(
                    { playerId: player.id, past: false },
                    { onError: () => setError(saveErrorMessage()) },
                  );
                }}
                disabled={!online || setPast.isPending}
                aria-label={`Bring ${player.name} back`}
                className="text-brand text-sm font-semibold disabled:opacity-60"
              >
                Bring back
              </button>
            )}
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </details>
  );
}

const leftText = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Where the team's managers pick its tournament squads (on each tournament's Teams tab). */
function TeamTournaments({ teamId }: { teamId: string }) {
  const tournaments = useTeamTournaments(teamId, true);
  if (!tournaments.data?.length) return null;
  return (
    <section aria-label="Tournaments" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Tournaments</h2>
      <ul className="flex flex-col gap-2">
        {tournaments.data.map((t) => (
          <li key={t.id}>
            <Link
              to={`/tournaments/${t.id}`}
              state={{ tab: 'teams' }}
              className="bg-surface border-line rounded-card flex items-center justify-between gap-3 border p-4"
            >
              <span className="font-display text-lg font-bold uppercase">{t.name}</span>
              <span className="text-ink-muted shrink-0 text-sm">
                {t.squads_final_at || t.status === 'completed'
                  ? `Squad final · ${t.squadSize}`
                  : `Pick the squad · ${t.squadSize}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const detailsForm = (player: Player) => ({
  role: player.role ?? '',
  battingStyle: player.batting_style ?? '',
  bowlingStyle: player.bowling_style ?? '',
  jerseyNumber: player.jersey_number?.toString() ?? '',
});

function SquadRow({
  teamId,
  player,
  isCaptain,
  access,
}: {
  teamId: string;
  player: Player;
  isCaptain: boolean;
  access: ReturnType<typeof squadRowAccess>;
}) {
  const online = useOnline();
  const updatePlayer = useUpdatePlayer(teamId);
  const setPast = useSetPastPlayer(teamId);
  const unlinkPlayer = useUnlinkPlayer();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'remove' | 'leave' | 'unlink' | null>(null);
  const [name, setName] = useState(player.name);
  const [nickname, setNickname] = useState(player.nickname ?? '');
  const [details, setDetails] = useState(() => detailsForm(player));
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      const result = validatePlayer({ name, nickname });
      if (!result.ok) return setError(result.error);
      const extra = validatePlayerDetails(details);
      if (!extra.ok) return setError(extra.error);
      setError(null);
      updatePlayer.mutate(
        { id: player.id, ...result.value, ...extra.value },
        {
          onSuccess: () => setEditing(false),
          onError: () => setError(saveErrorMessage()),
        },
      );
    };
    return (
      <li className="p-4">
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
          <SelectField
            label="Role"
            empty="Not set"
            options={PLAYER_ROLES}
            value={details.role}
            onChange={(e) => setDetails({ ...details, role: e.target.value })}
          />
          <SelectField
            label="Batting"
            empty="Not set"
            options={BATTING_STYLES}
            value={details.battingStyle}
            onChange={(e) => setDetails({ ...details, battingStyle: e.target.value })}
          />
          <SelectField
            label="Bowling"
            empty="Not set, or doesn’t bowl"
            options={BOWLING_STYLES}
            value={details.bowlingStyle}
            onChange={(e) => setDetails({ ...details, bowlingStyle: e.target.value })}
          />
          <TextField
            label="Jersey number"
            inputMode="numeric"
            maxLength={3}
            value={details.jerseyNumber}
            onChange={(e) => setDetails({ ...details, jerseyNumber: e.target.value })}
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
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <span>
        <Link to={`/p/${player.id}`} className="font-semibold">
          {player.name}
        </Link>
        {/* Read as "(c)"; seen as a yellow C. */}
        {isCaptain && (
          <>
            <span className="sr-only"> (c)</span>
            <span
              aria-hidden="true"
              className="bg-accent text-accent-ink font-display ml-2 px-1.5 text-xs font-bold"
            >
              C
            </span>
          </>
        )}
        {player.nickname && <span className="text-ink-muted ml-2">“{player.nickname}”</span>}
        {access.isMe ? (
          <span className="text-brand ml-2 text-sm font-semibold">You</span>
        ) : (
          access.joined && <span className="text-ink-muted ml-2 text-sm">Joined</span>
        )}
        {playerDetailsText(player) && (
          <span className="text-ink-muted block text-sm">{playerDetailsText(player)}</span>
        )}
      </span>
      {(access.canEdit || access.canRemove || access.canLeave || access.canUnlink) && (
        <span className="flex shrink-0 flex-wrap justify-end gap-4 text-sm font-semibold">
          {confirm ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const onError = () => setError(saveErrorMessage());
                  if (confirm === 'unlink') {
                    unlinkPlayer.mutate(player.id, { onSuccess: () => setConfirm(null), onError });
                  } else {
                    setPast.mutate({ playerId: player.id, past: true }, { onError });
                  }
                }}
                disabled={!online || setPast.isPending || unlinkPlayer.isPending}
                className="text-wicket disabled:opacity-60"
              >
                {confirm === 'remove' && `Move ${player.name} to past players?`}
                {confirm === 'leave' && 'Leave the team?'}
                {confirm === 'unlink' && `Unlink ${player.name}’s account?`}
              </button>
              <button type="button" onClick={() => setConfirm(null)}>
                Keep
              </button>
            </>
          ) : (
            <>
              {access.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setName(player.name);
                    setNickname(player.nickname ?? '');
                    setDetails(detailsForm(player));
                    setEditing(true);
                  }}
                  disabled={!online}
                  aria-label={`Edit ${player.name}`}
                  className="text-brand disabled:opacity-60"
                >
                  Edit
                </button>
              )}
              {access.canUnlink && (
                <button
                  type="button"
                  onClick={() => setConfirm('unlink')}
                  disabled={!online}
                  aria-label={`Unlink ${player.name}’s account`}
                  className="text-ink-muted disabled:opacity-60"
                >
                  Unlink
                </button>
              )}
              {access.canRemove ? (
                <button
                  type="button"
                  onClick={() => setConfirm('remove')}
                  disabled={!online}
                  aria-label={`Move ${player.name} to past players`}
                  className="text-ink-muted disabled:opacity-60"
                >
                  Move to past
                </button>
              ) : (
                access.canLeave && (
                  <button
                    type="button"
                    onClick={() => setConfirm('leave')}
                    disabled={!online}
                    className="text-ink-muted disabled:opacity-60"
                  >
                    Leave team
                  </button>
                )
              )}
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
      id="new-player"
      aria-label="Add player"
      className="bg-surface border-line rounded-card flex scroll-mt-24 flex-col gap-3 border p-4"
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
