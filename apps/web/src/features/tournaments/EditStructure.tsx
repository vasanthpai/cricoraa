import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FORM_PAGE } from '../../components/page';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { presetKeyOf } from '../matches/setup';
import { FormError, OfflineNotice, PrimaryButton } from '../teams/fields';
import {
  tournamentErrorMessage,
  useFixtures,
  useSaveStructure,
  useTournament,
  type Fixture,
  type TournamentDetails,
} from './api';
import { formFromStages, structureFrom } from './structure';
import { StructureEditor } from './StructureEditor';

/** Change a tournament's stages after it was created. */
export function EditStructure() {
  const { tournamentId = '' } = useParams();
  const auth = useAuth();
  const tournament = useTournament(tournamentId);
  const fixtures = useFixtures(tournamentId);

  if (tournament.isPending || fixtures.isPending) {
    return <main className="text-ink-muted mx-auto max-w-md p-6">Loading structure…</main>;
  }
  const t = tournament.data;
  const canEdit =
    t && auth.status === 'signedIn' && auth.user.id === t.owner_id && t.status !== 'completed';
  // Without the matches we can't tell which stages are fixed.
  if (!canEdit || !fixtures.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-bold">Can’t change the structure</h1>
        <p className="text-ink-muted">
          {t?.status === 'completed'
            ? 'The tournament is finished. Reopen it to change it.'
            : 'Check your connection. Only the organizer can change it.'}
        </p>
        <Link to={`/tournaments/${tournamentId}`} className="text-brand font-semibold">
          Back to the tournament
        </Link>
      </main>
    );
  }
  return <StructureForm tournament={t} fixtures={fixtures.data} />;
}

function StructureForm({
  tournament: t,
  fixtures,
}: {
  tournament: TournamentDetails;
  fixtures: Fixture[];
}) {
  const navigate = useNavigate();
  const online = useOnline();
  const save = useSaveStructure(t.id);
  const [form, setForm] = useState(() => formFromStages(t.stages));
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = structureFrom(form);
  const withMatches = new Set(fixtures.map((f) => f.stage_id));
  const back = `/tournaments/${t.id}`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!result.ok) return setError('Fix the stages marked above.');
    setError(null);
    save.mutate(result.stages, {
      onSuccess: () => void navigate(back, { replace: true }),
      onError: (cause) => setError(tournamentErrorMessage(cause, 'save the structure')),
    });
  };

  return (
    <main className={FORM_PAGE}>
      <header className="flex flex-col gap-1">
        <p className="text-ink-muted text-sm">{t.name}</p>
        <h1 className="text-2xl font-bold">Structure</h1>
      </header>
      <OfflineNotice />
      <form onSubmit={submit} aria-label="Structure" className="flex flex-col gap-6" noValidate>
        <StructureEditor
          form={form}
          onChange={(changed) => {
            setForm(changed);
            setError(null);
          }}
          problems={submitted && !result.ok ? result.problems : new Map()}
          teamCount={t.teams.length}
          defaultPreset={presetKeyOf(t.playing_conditions)}
          locked={(stage) => withMatches.has(stage.id)}
        />
        <p className="text-ink-muted text-sm">
          A changed format applies to matches that haven’t had their toss yet.
        </p>
        <FormError message={error} />
        <div className="flex gap-3">
          <Link
            to={back}
            replace
            className="border-line rounded-button border px-4 py-3 font-semibold"
          >
            Cancel
          </Link>
          <div className="flex flex-1 flex-col">
            <PrimaryButton type="submit" disabled={!online || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save structure'}
            </PrimaryButton>
          </div>
        </div>
      </form>
    </main>
  );
}
