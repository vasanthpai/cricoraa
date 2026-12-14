import { useState, type FormEvent } from 'react';
import { useOnline } from '../../lib/use-online';
import { FormError, PrimaryButton } from '../teams/fields';
import {
  tournamentErrorMessage,
  useRemoveStageFixtures,
  useSaveGroups,
  type Fixture,
  type TournamentDetails,
} from './api';
import { drawGroups, groupsProblem, type Placement } from './structure';

type Stage = TournamentDetails['stages'][number];

/** Who is in which group. The organizer places teams by hand or draws them at random. */
export function Groups({
  tournament: t,
  stage,
  fixtures,
  canEdit,
}: {
  tournament: TournamentDetails;
  stage: Stage;
  /** This stage's matches. */
  fixtures: readonly Fixture[];
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const unplaced = t.teams.filter((team) => !stage.groups.some((g) => g.teamIds.includes(team.id)));
  // Nobody is placed yet: go straight to placing them.
  const open = canEdit && fixtures.length === 0 && (editing || unplaced.length === t.teams.length);

  return (
    <section aria-label="Groups" className="flex flex-col gap-3">
      <h2 className="font-semibold">Groups</h2>
      {open && t.teams.length > 0 ? (
        <PlaceTeams
          tournament={t}
          stage={stage}
          initial={Object.fromEntries(
            stage.groups.flatMap((g) => g.teamIds.map((id) => [id, g.id] as const)),
          )}
          intro="Choose a group for each team, or let the app draw."
          onSaved={() => setEditing(false)}
        />
      ) : (
        <>
          <GroupList tournament={t} stage={stage} />
          {unplaced.length > 0 && (
            <p className="text-sm">
              Not in a group yet: {unplaced.map((team) => team.name).join(', ')}
            </p>
          )}
          {canEdit &&
            t.teams.length > 0 &&
            (fixtures.length === 0 ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-brand self-start font-semibold"
              >
                Change groups
              </button>
            ) : (
              <UnlockTeams stageId={stage.id} fixtures={fixtures} what="the groups" />
            ))}
        </>
      )}
    </section>
  );
}

/** The teams of every group in a stage. */
export function GroupList({
  tournament: t,
  stage,
}: {
  tournament: TournamentDetails;
  stage: Stage;
}) {
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  return (
    <div className="grid grid-cols-2 gap-2">
      {stage.groups.map((group) => (
        <section
          key={group.id}
          aria-label={group.name}
          className="bg-surface border-line rounded-card border p-3"
        >
          <h3 className="text-ink-muted text-sm font-semibold">{group.name}</h3>
          {group.teamIds.length === 0 && <p className="text-ink-muted text-sm">No teams</p>}
          <ul>
            {group.teamIds.map((id) => (
              <li key={id}>{teamName(id)}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function PlaceTeams({
  tournament: t,
  stage,
  initial,
  optional = false,
  intro,
  onSaved,
}: {
  tournament: TournamentDetails;
  stage: Stage;
  initial: Placement;
  /** A later stage: teams that didn't go through stay out of it. */
  optional?: boolean;
  intro: string;
  onSaved: () => void;
}) {
  const online = useOnline();
  const save = useSaveGroups();
  const [placement, setPlacement] = useState<Placement>(initial);
  const [drawn, setDrawn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groupIds = stage.groups.map((g) => g.id);
  const size = (groupId: string) => t.teams.filter((team) => placement[team.id] === groupId).length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const left = t.teams.filter((team) => !placement[team.id]);
    if (!optional && left.length > 0) return setError(`Choose a group for ${left[0]!.name}.`);
    const groups = stage.groups.map((g) => ({
      name: g.name,
      teamIds: t.teams.flatMap((team) => (placement[team.id] === g.id ? [team.id] : [])),
    }));
    const problem = optional ? groupsProblem(groups, 0) : null;
    if (problem) return setError(problem);
    setError(null);
    save.mutate(
      { stageId: stage.id, groupIds, placement },
      {
        onSuccess: onSaved,
        onError: (cause) => setError(tournamentErrorMessage(cause, 'save the groups')),
      },
    );
  };

  return (
    <form onSubmit={submit} aria-label="Groups" className="flex flex-col gap-3" noValidate>
      <p className="text-ink-muted text-sm">{intro}</p>
      {groupIds.length > 1 && (
        <button
          type="button"
          onClick={() => {
            setPlacement(
              drawGroups(
                t.teams.filter((team) => !optional || placement[team.id]).map((team) => team.id),
                groupIds,
              ),
            );
            setDrawn(true);
            setError(null);
          }}
          className="border-line rounded-button border px-4 py-3 font-semibold"
        >
          {drawn ? 'Draw again' : 'Draw at random'}
        </button>
      )}
      <ul className="flex flex-col gap-2">
        {t.teams.map((team) => (
          <li key={team.id}>
            <label className="bg-surface border-line rounded-card flex items-center justify-between gap-3 border p-3">
              <span className="font-semibold">{team.name}</span>
              <select
                value={placement[team.id] ?? ''}
                onChange={(event) => setPlacement({ ...placement, [team.id]: event.target.value })}
                className="bg-surface border-line rounded-button border px-3 py-2"
              >
                <option value="">{optional ? 'Not through' : 'Choose'}</option>
                {stage.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-ink-muted text-sm" aria-live="polite">
        {stage.groups.map((g) => `${g.name}: ${size(g.id)}`).join(' · ')}
      </p>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || save.isPending}>
        {save.isPending ? 'Saving…' : 'Save groups'}
      </PrimaryButton>
    </form>
  );
}

/** A stage's teams are fixed once its matches exist. Matches nobody has started can be removed. */
export function UnlockTeams({
  stageId,
  fixtures,
  what,
}: {
  stageId: string;
  fixtures: readonly Fixture[];
  /** "the groups", "who goes through". */
  what: string;
}) {
  const online = useOnline();
  const remove = useRemoveStageFixtures();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (fixtures.some((f) => f.toss !== null || f.state !== null)) {
    return (
      <p className="text-ink-muted text-sm">Matches have been played, so {what} can’t change.</p>
    );
  }
  const matches = fixtures.length === 1 ? '1 match' : `${fixtures.length} matches`;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink-muted text-sm">
        The matches are made. To change {what}, remove them and make them again; their dates and
        grounds are lost.
      </p>
      <FormError message={error} />
      <button
        type="button"
        disabled={!online || remove.isPending}
        onClick={() => {
          if (!confirm) return setConfirm(true);
          setError(null);
          remove.mutate(stageId, {
            onError: (cause) => setError(tournamentErrorMessage(cause, 'remove the matches')),
          });
        }}
        className="text-wicket self-start font-semibold disabled:opacity-60"
      >
        {confirm ? `Tap again to remove ${matches}` : `Remove ${matches}`}
      </button>
    </div>
  );
}
