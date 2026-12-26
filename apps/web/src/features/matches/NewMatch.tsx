import type { PresetKey } from '@cricoraa/schema';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { PAGE } from '../../components/page';
import { formatOf, track } from '../../lib/telemetry';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { saveErrorMessage, useAddPlayer, useCreateTeam, useMyTeams, useTeam } from '../teams/api';
import { FormError, OfflineNotice, PrimaryButton, TextField } from '../teams/fields';
import { suggestShortName, validatePlayer, validateTeam } from '../teams/team-form';
import { createMatchErrorMessage, useCreateMatch, useLastXi } from './api';
import {
  bowlingPlan,
  conditionsFrom,
  describeConditions,
  rulesFormFor,
  xiProblem,
  xisClash,
  type RulesForm,
  type Side,
  type Toss,
  type XiSelection,
} from './setup';
import { FormatStep, SetupBand, SetupButtons, TossStep, XiPicker } from './setup-steps';

const STEPS = ['Teams', 'Format', 'Home XI', 'Away XI', 'Toss'] as const;
const emptyXi = (): XiSelection => ({ playerIds: [], captainId: null, keeperId: null });

export function NewMatch() {
  const auth = useAuth();
  if (auth.status !== 'signedIn') return null;
  return <NewMatchFor ownerId={auth.user.id} />;
}

function NewMatchFor({ ownerId }: { ownerId: string }) {
  const navigate = useNavigate();
  const online = useOnline();
  const teams = useMyTeams(ownerId);
  const createMatch = useCreateMatch();

  const [step, setStep] = useState(0);
  const [teamIds, setTeamIds] = useState<Record<Side, string>>({ home: '', away: '' });
  const { home: homeTeamId, away: awayTeamId } = teamIds;
  const [presetKey, setPresetKey] = useState<PresetKey>('t8TennisBall');
  const [rules, setRules] = useState<RulesForm>(() => rulesFormFor('t8TennisBall'));
  const [homeXi, setHomeXi] = useState(emptyXi);
  const [awayXi, setAwayXi] = useState(emptyXi);
  const [toss, setToss] = useState<Partial<Toss>>({});
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [ground, setGround] = useState('');
  const [error, setError] = useState<string | null>(null);

  const teamName = (id: string) => teams.data?.find((team) => team.id === id)?.name ?? '';
  const conditions = conditionsFrom(presetKey, rules);
  const playersPerSide = conditions.ok ? conditions.value.playersPerSide : 0;
  const plan = conditions.ok ? bowlingPlan(conditions.value) : null;

  const stepProblem = (): string | null => {
    switch (step) {
      case 0:
        if (!homeTeamId || !awayTeamId) return 'Pick both teams.';
        return homeTeamId === awayTeamId ? 'Pick two different teams.' : null;
      case 1:
        if (!conditions.ok) return 'Fix the rules marked below.';
        return plan && plan.bowlersNeeded > playersPerSide
          ? 'Not enough players to bowl all the overs. Change the bowling limit.'
          : null;
      case 2:
        return xiProblem(homeXi, playersPerSide);
      case 3: {
        const clash = xisClash(homeXi.playerIds, awayXi.playerIds);
        if (clash) return 'A player picked for the home team can’t play for the away team too.';
        return xiProblem(awayXi, playersPerSide);
      }
      default:
        return toss.winner && toss.choice ? null : 'Enter the toss.';
    }
  };

  const next = (event: FormEvent) => {
    event.preventDefault();
    const problem = stepProblem();
    if (problem) return setError(problem);
    setError(null);
    if (step < STEPS.length - 1) return setStep(step + 1);
    if (!conditions.ok || !toss.winner || !toss.choice) return;
    createMatch.mutate(
      {
        homeTeamId,
        awayTeamId,
        conditions: conditions.value,
        toss: { winner: toss.winner, choice: toss.choice },
        homeXi,
        awayXi,
        visibility,
        ground,
      },
      {
        onSuccess: (matchId) => {
          track('match_created', { format: formatOf(conditions.value) });
          void navigate(`/matches/${matchId}`, { replace: true });
        },
        onError: (cause) => setError(createMatchErrorMessage(cause)),
      },
    );
  };

  const back = () => {
    setError(null);
    setStep(step - 1);
  };

  // A changed team invalidates the XI picked for that side.
  const pickTeam = (side: Side, id: string) => {
    setTeamIds((current) => ({ ...current, [side]: id }));
    (side === 'home' ? setHomeXi : setAwayXi)(emptyXi());
  };

  // A team created here fills the first empty slot. Reads the latest state, because a second
  // team can be added before the first one's slot has rendered.
  const pickNewTeam = (id: string) =>
    setTeamIds((current) =>
      !current.home ? { ...current, home: id } : !current.away ? { ...current, away: id } : current,
    );

  return (
    <main className={PAGE}>
      <SetupBand
        flow="New match"
        steps={STEPS}
        step={step}
        title={
          step === 2
            ? `${teamName(homeTeamId)} XI`
            : step === 3
              ? `${teamName(awayTeamId)} XI`
              : (STEPS[step] ?? '')
        }
      />
      <OfflineNotice />

      {/* The format step uses the whole width; the others read better at form width. */}
      <div className={`flex flex-col gap-6 ${step === 1 ? '' : 'w-full lg:max-w-2xl'}`}>
        {step === 0 && (
          <TeamsStep
            ownerId={ownerId}
            homeTeamId={homeTeamId}
            awayTeamId={awayTeamId}
            onPick={pickTeam}
            onCreated={pickNewTeam}
          />
        )}

        <form onSubmit={next} aria-label={STEPS[step]} className="flex flex-col gap-6" noValidate>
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
            <TeamXiStep
              teamId={homeTeamId}
              xi={homeXi}
              onChange={setHomeXi}
              size={playersPerSide}
            />
          )}
          {step === 3 && (
            <TeamXiStep
              teamId={awayTeamId}
              xi={awayXi}
              onChange={setAwayXi}
              size={playersPerSide}
              unavailable={homeXi.playerIds}
            />
          )}
          {step === 4 && (
            <TossStep
              names={{ home: teamName(homeTeamId), away: teamName(awayTeamId) }}
              toss={toss}
              onToss={setToss}
              visibility={visibility}
              onVisibility={setVisibility}
              ground={ground}
              onGround={setGround}
            />
          )}

          <FormError message={error} />
          <div className={step === 1 ? 'lg:ml-auto lg:w-1/2 lg:pl-4' : ''}>
            <SetupButtons onBack={step > 0 ? back : null}>
              {step < STEPS.length - 1 ? (
                <PrimaryButton type="submit">Next</PrimaryButton>
              ) : (
                <PrimaryButton type="submit" disabled={!online || createMatch.isPending}>
                  {createMatch.isPending ? 'Creating…' : 'Create match'}
                </PrimaryButton>
              )}
            </SetupButtons>
          </div>
        </form>
      </div>
    </main>
  );
}

function TeamsStep({
  ownerId,
  homeTeamId,
  awayTeamId,
  onPick,
  onCreated,
}: {
  ownerId: string;
  homeTeamId: string;
  awayTeamId: string;
  onPick: (side: Side, id: string) => void;
  onCreated: (id: string) => void;
}) {
  const teams = useMyTeams(ownerId);
  const createTeam = useCreateTeam(ownerId);
  const online = useOnline();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const addTeam = (event: FormEvent) => {
    event.preventDefault();
    const team = validateTeam({ name, shortName: suggestShortName(name) });
    if (!team.ok) return setError(team.error);
    setError(null);
    createTeam.mutate(team.value, {
      onSuccess: (created) => {
        setName('');
        onCreated(created.id);
      },
      onError: () => setError(saveErrorMessage()),
    });
  };

  const select = (side: Side, label: string, value: string) => (
    <label className="text-ink-muted flex flex-col gap-1 text-sm font-bold tracking-wide uppercase">
      {label}
      <select
        value={value}
        onChange={(event) => onPick(side, event.target.value)}
        className="bg-surface border-line rounded-button text-ink border-2 px-3 py-3 text-base font-normal tracking-normal normal-case"
      >
        <option value="">Choose a team</option>
        {teams.data?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name} ({team.squadSize})
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      {teams.isPending && <p className="text-ink-muted">Loading teams…</p>}
      {select('home', 'Home team', homeTeamId)}
      {select('away', 'Away team', awayTeamId)}
      <form
        onSubmit={addTeam}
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

/** A playing XI from the team's squad, adding new players to the squad on the way. */
function TeamXiStep({
  teamId,
  xi,
  onChange,
  size,
  unavailable = [],
}: {
  teamId: string;
  xi: XiSelection;
  onChange: (xi: XiSelection) => void;
  size: number;
  unavailable?: string[];
}) {
  const team = useTeam(teamId);
  const lastXi = useLastXi(teamId);
  const addPlayer = useAddPlayer(teamId);
  const online = useOnline();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  // A form can't sit inside the step's form, so the new player is added with a button.
  const add = () => {
    const player = validatePlayer({ name, nickname: '' });
    if (!player.ok) return setError(player.error);
    setError(null);
    addPlayer.mutate(player.value, {
      onSuccess: (created) => {
        setName('');
        onChange({ ...xi, playerIds: [...xi.playerIds, created.id] });
      },
      onError: () => setError(saveErrorMessage()),
    });
  };

  return (
    <XiPicker
      players={team.data?.squad ?? []}
      captainId={team.data?.captainId}
      lastXi={lastXi.data}
      loading={team.isPending}
      xi={xi}
      onChange={onChange}
      size={size}
      unavailable={unavailable}
    >
      <div className="bg-surface-muted rounded-card flex flex-col gap-3 p-4">
        <TextField
          label="Add a player to the squad"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
          autoComplete="off"
        />
        <FormError message={error} />
        <button
          type="button"
          onClick={add}
          disabled={!online || addPlayer.isPending}
          className="text-brand font-display self-start font-bold tracking-wide uppercase disabled:opacity-60"
        >
          + Add player
        </button>
      </div>
    </XiPicker>
  );
}
