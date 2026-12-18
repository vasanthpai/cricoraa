import type { PlaceSource } from '@cricoraa/engine';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useOnline } from '../../lib/use-online';
import { FormError, PrimaryButton } from '../teams/fields';
import {
  tournamentErrorMessage,
  useAddKnockoutMatch,
  useSaveEntrants,
  useSavePlanned,
  useUpdateTournament,
  type Fixture,
  type TournamentDetails,
} from './api';
import type { BracketMatch, KnockoutView } from './bracket';
import { DateGroundForm } from './FixtureCard';
import { UnlockTeams } from './Groups';
import { whenText } from './labels';
import { DrawOfLots, drawKey } from './PointsTable';
import { shuffle } from './structure';
import { levelTeams, type GroupTable } from './table';

/** A knockout from "who could get there" to the final. The organizer confirms every step. */
export function KnockoutSection({
  tournament: t,
  stageIndex,
  view,
  tables,
  nextNumber,
  canEdit,
  header,
  card,
}: {
  tournament: TournamentDetails;
  stageIndex: number;
  view: KnockoutView<Fixture>;
  tables: GroupTable[];
  nextNumber: number;
  canEdit: boolean;
  header: ReactNode;
  card: (f: Fixture) => ReactNode;
}) {
  const stage = t.stages[stageIndex]!;
  const previous = t.stages[stageIndex - 1];
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  const fixtures = view.matches.flatMap((m) => (m.fixture ? [m.fixture] : []));
  const canConfirm = !view.problem && !view.confirmed && (view.from?.done ?? true);
  const level =
    canConfirm && view.from && previous
      ? levelTeams(previous.id, tables, view.from.qualifiers)
      : [];
  const confirming = canConfirm && canEdit;
  const enters = (m: BracketMatch<Fixture>) =>
    m.match.home.type === 'entrant' || m.match.away.type === 'entrant';

  return (
    <section aria-label={stage.name} className="flex flex-col gap-4">
      {header}
      {view.problem && (
        <p className="bg-surface-muted rounded-card px-4 py-3 text-sm">{view.problem}</p>
      )}
      {level.map((teams) => (
        <DrawOfLots
          key={drawKey(teams)}
          tournament={t}
          teams={teams.map((id) => ({ id, name: teamName(id) }))}
          canEdit={canEdit}
        />
      ))}
      {confirming && (
        <ConfirmEntrants
          // A corrected result or a draw of lots changes who goes through.
          key={view.entrants.map((e) => e.suggested).join()}
          tournament={t}
          stageId={stage.id}
          view={view}
          previousName={previous?.name ?? null}
          nextNumber={nextNumber}
        />
      )}
      <ul className="flex flex-col gap-2">
        {view.matches
          .filter((m) => m.fixture?.status !== 'live' && !(confirming && enters(m)))
          .map((m) =>
            m.fixture ? (
              card(m.fixture)
            ) : (
              <PlannedCard
                key={m.key}
                tournament={t}
                stageId={stage.id}
                match={m}
                nextNumber={nextNumber}
                canEdit={canEdit}
              />
            ),
          )}
      </ul>
      {view.undecidedFinal && canEdit && <PickChampion tournament={t} view={view} />}
      {view.confirmed && canEdit && fixtures.every((f) => !f.toss && !f.state) && (
        <UnlockTeams
          stageId={stage.id}
          fixtures={fixtures}
          what={previous ? 'who goes through' : 'who plays whom'}
        />
      )}
    </section>
  );
}

function TeamSelect({
  label,
  value,
  tournament: t,
  onChange,
}: {
  label: string;
  value: string;
  tournament: TournamentDetails;
  onChange: (id: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
      >
        <option value="">Choose a team</option>
        {t.teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Who enters the knockout and who plays whom: filled in from the tables, all of it changeable. */
function ConfirmEntrants({
  tournament: t,
  stageId,
  view,
  previousName,
  nextNumber,
}: {
  tournament: TournamentDetails;
  stageId: string;
  view: KnockoutView<Fixture>;
  previousName: string | null;
  nextNumber: number;
}) {
  const online = useOnline();
  const save = useSaveEntrants();
  const [teams, setTeams] = useState(() => view.entrants.map((e) => e.suggested ?? ''));
  const [drawn, setDrawn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const open = teams.findIndex((id) => !id);
    if (open >= 0) {
      return setError(
        previousName
          ? `Choose the team for ${view.entrants[open]!.text}.`
          : 'Choose a team for every place.',
      );
    }
    const twice = teams.find((id, i) => teams.indexOf(id) !== i);
    if (twice) return setError(`${teamName(twice)} is picked twice.`);
    setError(null);
    const first = view.matches.flatMap(({ key, match: { home, away } }) =>
      home.type === 'entrant' && away.type === 'entrant'
        ? [{ key, home: teams[home.entrant - 1]!, away: teams[away.entrant - 1]! }]
        : [],
    );
    save.mutate(
      {
        stageId,
        teams,
        matches: first.map((m, i) => ({ ...m, matchNumber: nextNumber + i })),
      },
      { onError: (cause) => setError(tournamentErrorMessage(cause, 'confirm the teams')) },
    );
  };

  const side = (source: PlaceSource, text: string) => {
    if (source.type !== 'entrant') return <p className="text-ink-muted text-sm">{text}</p>;
    const index = source.entrant - 1;
    return (
      <TeamSelect
        label={view.entrants[index]!.text}
        value={teams[index]!}
        tournament={t}
        onChange={(id) => {
          setTeams((now) => now.map((other, i) => (i === index ? id : other)));
          setError(null);
        }}
      />
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Confirm the teams"
      className="bg-surface-muted rounded-card flex flex-col gap-4 p-4"
      noValidate
    >
      <p>
        {previousName
          ? `${previousName} is over. Check who goes through and who plays whom, then confirm.`
          : 'Set who plays whom, or let the app draw.'}
      </p>
      {!previousName && (
        <button
          type="button"
          onClick={() => {
            setTeams(shuffle(t.teams.map((team) => team.id)));
            setDrawn(true);
            setError(null);
          }}
          className="border-line bg-surface rounded-button border px-4 py-3 font-semibold"
        >
          {drawn ? 'Draw again' : 'Draw at random'}
        </button>
      )}
      {view.matches.map(({ key, label, match, home, away }) =>
        match.home.type === 'entrant' || match.away.type === 'entrant' ? (
          <fieldset
            key={key}
            className="bg-surface border-line rounded-card flex flex-col gap-2 border p-3"
          >
            <legend className="sr-only">{label}</legend>
            <span aria-hidden className="text-ink-muted text-sm">
              {label}
            </span>
            {side(match.home, home.text)}
            <span className="text-ink-muted text-sm">v</span>
            {side(match.away, away.text)}
          </fieldset>
        ) : null,
      )}
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || save.isPending}>
        {save.isPending ? 'Saving…' : 'Confirm and make the matches'}
      </PrimaryButton>
    </form>
  );
}

/** A match still waiting for its teams. It can have a date and ground already. */
function PlannedCard({
  tournament: t,
  stageId,
  match: m,
  nextNumber,
  canEdit,
}: {
  tournament: TournamentDetails;
  stageId: string;
  match: BracketMatch<Fixture>;
  nextNumber: number;
  canEdit: boolean;
}) {
  const save = useSavePlanned(t.id);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="border-line rounded-card flex flex-col gap-2 border border-dashed p-4">
      <span className="text-ink-muted text-sm">{m.label}</span>
      <p className="font-semibold">
        {m.home.text} v {m.away.text}
      </p>
      <p className="text-ink-muted text-sm">
        {whenText(m.planned?.scheduledAt ?? null)}
        {m.planned?.ground && ` · ${m.planned.ground}`}
      </p>
      {canEdit && m.ready && (
        <ConfirmMatch
          key={`${m.home.teamId}-${m.away.teamId}`}
          tournament={t}
          stageId={stageId}
          match={m}
          nextNumber={nextNumber}
        />
      )}
      {canEdit &&
        (editing ? (
          <DateGroundForm
            label={`Date and ground of ${m.label}`}
            scheduledAt={m.planned?.scheduledAt ?? null}
            ground={m.planned?.ground ?? null}
            saving={save.isPending}
            error={error}
            onCancel={() => setEditing(false)}
            onSave={(scheduledAt, ground) => {
              setError(null);
              save.mutate(
                { stageId, planned: { key: m.key, scheduledAt, ground: ground.trim() || null } },
                {
                  onSuccess: () => setEditing(false),
                  onError: (cause) => setError(tournamentErrorMessage(cause)),
                },
              );
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-ink-muted self-start font-semibold"
          >
            Set date and ground
          </button>
        ))}
    </li>
  );
}

/** The matches before it are over: confirm who plays this one. */
function ConfirmMatch({
  tournament: t,
  stageId,
  match: m,
  nextNumber,
}: {
  tournament: TournamentDetails;
  stageId: string;
  match: BracketMatch<Fixture>;
  nextNumber: number;
}) {
  const online = useOnline();
  const add = useAddKnockoutMatch();
  const [home, setHome] = useState(m.home.teamId ?? '');
  const [away, setAway] = useState(m.away.teamId ?? '');
  const [error, setError] = useState<string | null>(null);
  const undecided = !m.home.teamId || !m.away.teamId;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!home || !away) return setError('Choose both teams.');
    if (home === away) return setError('Choose two different teams.');
    setError(null);
    add.mutate(
      { stageId, match: { key: m.key, home, away, matchNumber: nextNumber } },
      { onError: (cause) => setError(tournamentErrorMessage(cause, 'make the match')) },
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label={`Confirm ${m.label}`}
      className="flex flex-col gap-3"
      noValidate
    >
      {undecided && <p className="text-sm">A match before this had no winner. Choose who plays.</p>}
      <TeamSelect label="First team" value={home} tournament={t} onChange={setHome} />
      <TeamSelect label="Second team" value={away} tournament={t} onChange={setAway} />
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || add.isPending}>
        {add.isPending ? 'Saving…' : 'Confirm and make the match'}
      </PrimaryButton>
    </form>
  );
}

/** A final without a winner: the organizer names the champions, or leaves the title shared. */
function PickChampion({
  tournament: t,
  view,
}: {
  tournament: TournamentDetails;
  view: KnockoutView<Fixture>;
}) {
  const online = useOnline();
  const update = useUpdateTournament(t.id);
  const [error, setError] = useState<string | null>(null);
  const final = view.matches.at(-1)!;
  const choices = [
    ...[final.home, final.away].map(({ teamId, text }) => ({ teamId, text })),
    { teamId: null, text: 'Nobody, or the title is shared' },
  ];
  return (
    <fieldset className="bg-surface-muted rounded-card flex flex-col gap-2 p-4">
      <legend className="sr-only">Champions</legend>
      <p className="font-semibold">The final had no winner. Who are the champions?</p>
      {choices.map(({ teamId, text }) => (
        <label key={teamId ?? 'nobody'} className="flex items-center gap-3">
          <input
            type="radio"
            name="champion"
            checked={view.champion === teamId}
            disabled={!online || update.isPending}
            onChange={() => {
              setError(null);
              update.mutate(
                { champion_team_id: teamId },
                { onError: (cause) => setError(tournamentErrorMessage(cause)) },
              );
            }}
            className="size-5"
          />
          {text}
        </label>
      ))}
      <FormError message={error} />
    </fieldset>
  );
}
