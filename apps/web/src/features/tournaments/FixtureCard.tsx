import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { TeamBadge, type TeamLook } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import { rosterOf, teamScores } from '../live/preview';
import { resultText } from '../scoring/session';
import { FixtureScorer } from './FixtureScorer';
import { FormError, PrimaryButton, TextField } from '../teams/fields';
import { tournamentErrorMessage, useRemoveFixture, useUpdateFixture, type Fixture } from './api';
import { whenText } from './labels';
import { RecordResult, UndoResult } from './RecordResult';
import { offFieldResult } from './table';
import { isoFromLocal, localFromIso } from './tournament-form';

/** A stage's or round's matches: one card, a row each, like the mockup's fixture list. */
export const FIXTURE_LIST = 'bg-surface border-line rounded-card divide-line divide-y border';

const STATUS_TONE: Record<string, string> = {
  Live: 'text-wicket',
  Result: 'text-ink',
  'Toss done': 'text-brand',
  'Not started': 'text-ink-muted',
};

function fixtureStatus(f: Fixture): string {
  if (f.status === 'completed') return 'Result';
  if (f.status === 'live') return 'Live';
  if (f.toss) return 'Toss done';
  return 'Not started';
}

export function FixtureCard({
  tournamentId,
  fixture: f,
  names,
  teams,
  label,
  knockout = false,
  note = null,
  needs = null,
  isOwner,
  canEdit,
}: {
  tournamentId: string;
  fixture: Fixture;
  names: { home: string; away: string };
  teams: { home: TeamLook | undefined; away: TeamLook | undefined };
  /** The group, or the place in the knockout. */
  label: string | null;
  knockout?: boolean;
  /** Who goes through, when the result alone doesn't say it. */
  note?: string | null;
  /** "What they need", for a league match still to play. */
  needs?: ReactNode;
  isOwner: boolean;
  canEdit: boolean;
}) {
  const online = useOnline();
  const update = useUpdateFixture(tournamentId);
  const remove = useRemoveFixture(tournamentId);
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [scorer, setScorer] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = f.toss !== null;
  const played = (f.state?.innings.length ?? 0) > 0;
  const result = f.state?.result ?? null;
  const scores = teamScores({ ...names, state: f.state });

  const save = (scheduledAt: string | null, ground: string) => {
    setError(null);
    update.mutate(
      { id: f.id, scheduledAt, ground },
      {
        onSuccess: () => setEditing(false),
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };

  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-ink-muted text-sm font-bold tracking-wide uppercase">
          Match {f.match_number}
          {label && ` · ${label}`}
        </span>
        <span
          className={`font-display text-sm font-bold tracking-wide uppercase ${STATUS_TONE[fixtureStatus(f)]}`}
        >
          {fixtureStatus(f)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <span className="flex shrink-0 gap-1">
          <TeamBadge team={teams.home} />
          <TeamBadge team={teams.away} />
        </span>
        <p className="font-semibold">
          {names.home} v {names.away}
        </p>
      </div>
      {scores.length > 0 && <p className="font-score text-sm tabular-nums">{scores.join(' · ')}</p>}
      {result && <p className="text-score font-semibold">{resultText(result, rosterOf(names))}</p>}
      {note && <p className="text-sm">{note}</p>}
      <p className="text-ink-muted text-sm">
        {whenText(f.scheduled_at)}
        {f.ground && ` · ${f.ground}`}
      </p>
      {!started && !result && needs}

      {scorer && (
        <FixtureScorer
          matchId={f.id}
          names={names}
          assigned={f.assigned_scorer_id !== null}
          onClose={() => setScorer(false)}
        />
      )}
      {recording ? (
        <RecordResult
          fixture={f}
          names={names}
          knockout={knockout}
          onClose={() => setRecording(false)}
        />
      ) : editing ? (
        <DateGroundForm
          label={`Edit match ${f.match_number}`}
          scheduledAt={f.scheduled_at}
          ground={f.ground}
          saving={update.isPending}
          error={error}
          onCancel={() => setEditing(false)}
          onSave={save}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {isOwner && started ? (
            <Link to={`/matches/${f.id}`} className="text-brand font-semibold">
              Open match
            </Link>
          ) : played ? (
            <Link to={`/m/${f.id}`} className="text-brand font-semibold">
              {result ? 'Scorecard' : 'Watch live'}
            </Link>
          ) : (
            canEdit &&
            !result && (
              <Link
                to={`/tournaments/${tournamentId}/fixtures/${f.id}/start`}
                className="text-brand font-semibold"
              >
                Start match
              </Link>
            )
          )}
          {canEdit && !result && !scorer && (
            <button
              type="button"
              onClick={() => setScorer(true)}
              className="text-ink-muted font-semibold"
            >
              {f.assigned_scorer_id ? 'Scorer: set' : 'Scorer link'}
            </button>
          )}
          {canEdit && !played && !result && (
            <button
              type="button"
              onClick={() => setRecording(true)}
              className="text-ink-muted font-semibold"
            >
              Not played?
            </button>
          )}
          {canEdit && offFieldResult(f.state) && <UndoResult fixture={f} />}
          {canEdit && !started && !result && (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-ink-muted font-semibold"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={!online || remove.isPending}
                onClick={() => {
                  if (!confirmRemove) return setConfirmRemove(true);
                  remove.mutate(f.id, {
                    onError: (cause) => setError(tournamentErrorMessage(cause, 'remove it')),
                  });
                }}
                className="text-wicket font-semibold disabled:opacity-60"
              >
                {confirmRemove ? 'Tap again to remove' : 'Remove'}
              </button>
            </>
          )}
          {!editing && <FormError message={error} />}
        </div>
      )}
    </li>
  );
}

/** When and where a match is played. */
export function DateGroundForm({
  label,
  scheduledAt,
  ground: savedGround,
  saving,
  error,
  onCancel,
  onSave,
}: {
  label: string;
  scheduledAt: string | null;
  ground: string | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (scheduledAt: string | null, ground: string) => void;
}) {
  const online = useOnline();
  const [when, setWhen] = useState(localFromIso(scheduledAt));
  const [ground, setGround] = useState(savedGround ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(isoFromLocal(when), ground);
  };
  return (
    <form onSubmit={submit} aria-label={label} className="flex flex-col gap-3" noValidate>
      <TextField
        label="Date and time"
        type="datetime-local"
        value={when}
        onChange={(event) => setWhen(event.target.value)}
      />
      <TextField
        label="Ground"
        value={ground}
        onChange={(event) => setGround(event.target.value)}
        maxLength={120}
        autoComplete="off"
      />
      <FormError message={error} />
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="border-line rounded-button border px-4 py-2 font-semibold"
        >
          Cancel
        </button>
        <PrimaryButton type="submit" disabled={!online || saving}>
          Save
        </PrimaryButton>
      </div>
    </form>
  );
}
