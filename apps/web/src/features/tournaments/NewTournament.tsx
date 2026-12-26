import {
  getTournamentRulesPreset,
  TOURNAMENT_RULES_PRESETS,
  PRESETS,
  type PresetKey,
  type StructurePresetKey,
  type TournamentRulesPresetKey,
} from '@cricoraa/schema';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { CARD_GRID, PAGE } from '../../components/page';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { bowlingPlan, conditionsFrom, describeConditions, rulesFormFor } from '../matches/setup';
import { Choice, FormatStep, SetupBand, SetupButtons, SWITCH } from '../matches/setup-steps';
import { ownedTeams, saveErrorMessage, useCreateTeam, useMyTeams } from '../teams/api';
import { FormError, OfflineNotice, PrimaryButton, TextField } from '../teams/fields';
import { suggestShortName, validateTeam } from '../teams/team-form';
import {
  fetchTeamSquads,
  fetchTournament,
  tournamentErrorMessage,
  useAddTeams,
  useCreateTournament,
} from './api';
import { RULES_PRESET_LABEL } from './labels';
import { formFromPreset, stageSummary, structureFrom } from './structure';
import { StructureEditor, StructurePresets } from './StructureEditor';
import { LastSquadChoice } from './LastSquadChoice';
import {
  detailsProblems,
  randomSuffix,
  slugFor,
  squadPlan,
  type DetailsForm,
} from './tournament-form';

const STEPS = ['Details', 'Format', 'Points', 'Teams', 'Structure'] as const;
const RULES_KEYS = Object.keys(TOURNAMENT_RULES_PRESETS) as TournamentRulesPresetKey[];

export function NewTournament() {
  const auth = useAuth();
  if (auth.status !== 'signedIn') return null;
  return <NewTournamentFor ownerId={auth.user.id} />;
}

function NewTournamentFor({ ownerId }: { ownerId: string }) {
  const navigate = useNavigate();
  const online = useOnline();
  const createTournament = useCreateTournament();
  const addTeams = useAddTeams();
  const [suffix] = useState(() => randomSuffix());

  const [step, setStep] = useState(0);
  const [details, setDetails] = useState<DetailsForm>({
    name: '',
    slug: '',
    startsOn: '',
    endsOn: '',
    ground: '',
    visibility: 'public',
  });
  // The link follows the name until the organizer edits it.
  const [slugEdited, setSlugEdited] = useState(false);
  const slug = slugEdited ? details.slug : slugFor(details.name, suffix);
  const [presetKey, setPresetKey] = useState<PresetKey>('t8TennisBall');
  const [rules, setRules] = useState(() => rulesFormFor('t8TennisBall'));
  const [rulesKey, setRulesKey] = useState<TournamentRulesPresetKey>('standard');
  const [oneTeamPerPlayer, setOneTeamPerPlayer] = useState(true);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [fromLastSquad, setFromLastSquad] = useState(true);
  const [structureKey, setStructureKey] = useState<StructurePresetKey>('league');
  const [stages, setStages] = useState(() => formFromPreset('league'));
  const structure = structureFrom(stages);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const conditions = conditionsFrom(presetKey, rules);
  const plan = conditions.ok ? bowlingPlan(conditions.value) : null;
  const playersPerSide = conditions.ok ? conditions.value.playersPerSide : 0;
  const problems = detailsProblems({ ...details, slug });
  const wide = step === 1 || step === 4;

  const stepProblem = (): string | null => {
    switch (step) {
      case 0:
        return Object.values(problems)[0] ?? null;
      case 1:
        if (!conditions.ok) return 'Fix the rules marked below.';
        return plan && plan.bowlersNeeded > playersPerSide
          ? 'Not enough players to bowl all the overs. Change the bowling limit.'
          : null;
      case 2:
        return null;
      case 3:
        return teamIds.length < 2 ? 'Pick at least two teams.' : null;
      default:
        return structure.ok ? null : 'Fix the stages marked above.';
    }
  };

  const create = async () => {
    if (!conditions.ok || !structure.ok) return;
    setSaving(true);
    try {
      const tournamentId = await createTournament.mutateAsync({
        name: details.name.trim(),
        slug,
        conditions: conditions.value,
        rules: { ...getTournamentRulesPreset(rulesKey), oneTeamPerPlayer },
        stages: structure.stages,
        visibility: details.visibility,
        startsOn: details.startsOn,
        endsOn: details.endsOn,
        ground: details.ground.trim(),
      });
      // Teams join with their whole squads, or their last tournament's; the organizer trims
      // them on the tournament page.
      const [tournament, { squads, accounts }] = await Promise.all([
        fetchTournament('id', tournamentId),
        fetchTeamSquads(teamIds, fromLastSquad, tournamentId),
      ]);
      const squad = squadPlan(squads, oneTeamPerPlayer, [], accounts);
      // One group takes everyone; with more, the organizer places or draws the teams next.
      const first = tournament?.stages[0];
      await addTeams.mutateAsync({
        tournamentId,
        teamIds,
        group:
          first?.groups.length === 1 ? { stageId: first.id, groupId: first.groups[0]!.id } : null,
        squad: squad.rows,
      });
      void navigate(`/tournaments/${tournamentId}`, {
        replace: true,
        state: { skipped: squad.skipped.length },
      });
    } catch (cause) {
      setError(tournamentErrorMessage(cause, 'create the tournament'));
      setSaving(false);
    }
  };
  const next = (event: FormEvent) => {
    event.preventDefault();
    const problem = stepProblem();
    if (problem) return setError(problem);
    setError(null);
    if (step < STEPS.length - 1) return setStep(step + 1);
    void create();
  };

  return (
    <main className={PAGE}>
      <SetupBand flow="New tournament" steps={STEPS} step={step} title={STEPS[step] ?? ''} />
      <OfflineNotice />

      {/* Format and structure use the whole width; the others read better at form width. */}
      <div className={`flex flex-col gap-6 ${wide ? '' : 'w-full lg:max-w-2xl'}`}>
        {step === 3 && (
          <TeamsPicker
            ownerId={ownerId}
            picked={teamIds}
            onPicked={setTeamIds}
            fromLastSquad={fromLastSquad}
            onFromLastSquad={setFromLastSquad}
          />
        )}

        <form onSubmit={next} aria-label={STEPS[step]} className="flex flex-col gap-6" noValidate>
          {step === 0 && (
            <div className="flex flex-col gap-4">
              <TextField
                label="Tournament name"
                value={details.name}
                onChange={(event) => setDetails({ ...details, name: event.target.value })}
                autoComplete="off"
              />
              <div className="flex flex-col gap-1">
                <TextField
                  label="Link"
                  value={slug}
                  onChange={(event) => {
                    setSlugEdited(true);
                    setDetails({ ...details, slug: event.target.value.toLowerCase() });
                  }}
                  autoComplete="off"
                  autoCapitalize="off"
                  aria-describedby="slug-help"
                />
                <p id="slug-help" className="text-ink-muted text-sm">
                  The public page will be at /t/{slug || '…'}
                </p>
                {details.name && <FormError message={problems.slug ?? null} />}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Starts (optional)"
                  type="date"
                  value={details.startsOn}
                  onChange={(event) => setDetails({ ...details, startsOn: event.target.value })}
                />
                <TextField
                  label="Ends (optional)"
                  type="date"
                  value={details.endsOn}
                  onChange={(event) => setDetails({ ...details, endsOn: event.target.value })}
                />
              </div>
              <TextField
                label="Ground (optional)"
                value={details.ground}
                onChange={(event) => setDetails({ ...details, ground: event.target.value })}
                autoComplete="off"
              />
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-2 text-sm font-semibold">Who can see it?</legend>
                <Choice
                  name="visibility"
                  checked={details.visibility === 'public'}
                  onChange={() => setDetails({ ...details, visibility: 'public' })}
                >
                  Anyone with the link
                </Choice>
                <Choice
                  name="visibility"
                  checked={details.visibility === 'private'}
                  onChange={() => setDetails({ ...details, visibility: 'private' })}
                >
                  Only me
                </Choice>
              </fieldset>
            </div>
          )}

          {step === 1 && (
            <FormatStep
              presetKey={presetKey}
              rules={rules}
              errors={conditions.ok ? {} : conditions.errors}
              summary={conditions.ok ? describeConditions(conditions.value) : null}
              plan={plan}
              onPreset={(key) => {
                setPresetKey(key);
                setRules(rulesFormFor(key));
              }}
              onRules={setRules}
              titled
            />
          )}

          {step === 2 && (
            <div className="flex flex-col gap-5">
              <fieldset className="flex flex-col gap-2">
                <legend className="font-display mb-2 text-lg font-bold uppercase">
                  Points and tie-breakers
                </legend>
                {RULES_KEYS.map((key) => (
                  <label
                    key={key}
                    className={`rounded-card bg-surface flex cursor-pointer gap-3 border-2 p-3 ${
                      rulesKey === key ? 'border-brand border-l-[6px]' : 'border-line'
                    }`}
                  >
                    <input
                      type="radio"
                      name="rules"
                      checked={rulesKey === key}
                      onChange={() => setRulesKey(key)}
                      className="mt-1 size-5"
                    />
                    <span className="flex flex-col gap-1">
                      <span className="font-display text-lg font-bold uppercase">
                        {RULES_PRESET_LABEL[key].title}
                      </span>
                      <span className="text-ink-muted text-sm">
                        {RULES_PRESET_LABEL[key].detail}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="bg-surface border-line rounded-card flex cursor-pointer items-center justify-between gap-3 border px-4 py-3 font-semibold">
                A player can play for one team only
                <input
                  type="checkbox"
                  checked={oneTeamPerPlayer}
                  onChange={(event) => setOneTeamPerPlayer(event.target.checked)}
                  className={SWITCH}
                />
              </label>
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <StructurePresets
                titled
                picked={structureKey}
                onPick={(key, form) => {
                  setStructureKey(key);
                  setStages(form);
                  setError(null);
                }}
              />
              <div className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">What you’ll get</h2>
                <section
                  aria-label="What you’ll get"
                  className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-2 overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-40 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
                  />
                  <p className="font-display relative text-2xl font-extrabold uppercase">
                    {details.name.trim() || 'Your tournament'}
                  </p>
                  <p className="text-panel-muted relative text-sm">
                    {teamIds.length} teams · {PRESETS[presetKey].name} ·{' '}
                    {RULES_PRESET_LABEL[rulesKey].title}
                  </p>
                  <ol className="relative flex flex-col gap-1">
                    {stages.map((stage, index) => (
                      <li key={stage.key} className="flex flex-wrap items-baseline gap-2 text-sm">
                        <span
                          className={`font-display px-2 py-0.5 font-bold tracking-wide uppercase ${
                            stage.kind === 'knockout'
                              ? 'bg-accent text-accent-ink'
                              : 'bg-brand text-brand-ink'
                          }`}
                        >
                          {stage.name || 'Stage'}
                        </span>
                        <span className="text-panel-muted">
                          {stageSummary(stages, index, teamIds.length)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
                <StructureEditor
                  form={stages}
                  onChange={(form) => {
                    setStages(form);
                    setError(null);
                  }}
                  // Marked once "Create tournament" was tapped, not while still changing things.
                  problems={error && !structure.ok ? structure.problems : new Map()}
                  teamCount={teamIds.length}
                  defaultPreset={presetKey}
                />
              </div>
            </div>
          )}

          <FormError message={error} />
          <div className={wide ? 'lg:ml-auto lg:w-1/2 lg:pl-3' : ''}>
            <SetupButtons
              onBack={
                step > 0
                  ? () => {
                      setError(null);
                      setStep(step - 1);
                    }
                  : null
              }
            >
              {step < STEPS.length - 1 ? (
                <PrimaryButton type="submit">Next</PrimaryButton>
              ) : (
                <PrimaryButton type="submit" disabled={!online || saving}>
                  {saving ? 'Creating…' : 'Create tournament'}
                </PrimaryButton>
              )}
            </SetupButtons>
          </div>
        </form>
      </div>
    </main>
  );
}

/** Pick teams to enter, creating new ones on the way. */
function TeamsPicker({
  ownerId,
  picked,
  onPicked,
  fromLastSquad,
  onFromLastSquad,
}: {
  ownerId: string;
  picked: string[];
  onPicked: (ids: string[]) => void;
  fromLastSquad: boolean;
  onFromLastSquad: (checked: boolean) => void;
}) {
  const teams = useMyTeams(ownerId);
  const createTeam = useCreateTeam(ownerId);
  const online = useOnline();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    onPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const team = validateTeam({ name, shortName: suggestShortName(name) });
    if (!team.ok) return setError(team.error);
    setError(null);
    createTeam.mutate(team.value, {
      onSuccess: (created) => {
        setName('');
        onPicked([...picked, created.id]);
      },
      onError: () => setError(saveErrorMessage()),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted text-sm" aria-live="polite">
        {picked.length} {picked.length === 1 ? 'team' : 'teams'} picked. You can change squads
        later.
      </p>
      <LastSquadChoice checked={fromLastSquad} onChange={onFromLastSquad} />
      {teams.isPending && <p className="text-ink-muted">Loading teams…</p>}
      <fieldset className={CARD_GRID}>
        <legend className="sr-only">Your teams</legend>
        {ownedTeams(teams.data).map((team) => (
          <label
            key={team.id}
            className="bg-surface border-line rounded-card has-checked:border-brand flex cursor-pointer items-center gap-3 border-2 p-3 font-semibold has-checked:border-l-[6px]"
          >
            <input
              type="checkbox"
              checked={picked.includes(team.id)}
              onChange={() => toggle(team.id)}
              className="size-5"
            />
            <span className="flex-1">{team.name}</span>
            <span className="text-ink-muted text-sm">
              {team.squadSize} {team.squadSize === 1 ? 'player' : 'players'}
            </span>
          </label>
        ))}
      </fieldset>
      <form
        onSubmit={add}
        aria-label="Add a team"
        className="bg-surface-muted rounded-card flex flex-col gap-3 p-4"
        noValidate
      >
        <TextField
          label="New team name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
        />
        <FormError message={error} />
        <button
          type="submit"
          disabled={!online || createTeam.isPending}
          className="text-brand font-display self-start font-bold tracking-wide uppercase disabled:opacity-60"
        >
          + Add team
        </button>
      </form>
    </div>
  );
}
