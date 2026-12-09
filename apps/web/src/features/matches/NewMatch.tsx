import { PRESETS, type PresetKey } from '@cricoraa/schema';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { formatOf, track } from '../../lib/telemetry';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { saveErrorMessage, useAddPlayer, useCreateTeam, useMyTeams, useTeam } from '../teams/api';
import { FormError, OfflineNotice, PrimaryButton, TextField } from '../teams/fields';
import { suggestShortName, validatePlayer, validateTeam } from '../teams/team-form';
import { createMatchErrorMessage, useCreateMatch } from './api';
import {
  battingFirst,
  bowlingPlan,
  conditionsFrom,
  describeConditions,
  rulesFormFor,
  xiProblem,
  xisClash,
  type RulesField,
  type RulesForm,
  type Side,
  type Toss,
  type XiSelection,
} from './setup';

const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];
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
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <p className="text-ink-muted text-sm">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="text-2xl font-bold">
          {step === 2
            ? `${teamName(homeTeamId)} XI`
            : step === 3
              ? `${teamName(awayTeamId)} XI`
              : STEPS[step]}
        </h1>
      </header>
      <OfflineNotice />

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
          />
        )}
        {step === 2 && (
          <XiStep teamId={homeTeamId} xi={homeXi} onChange={setHomeXi} size={playersPerSide} />
        )}
        {step === 3 && (
          <XiStep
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
        <div className="flex gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={back}
              className="border-line rounded-button border px-4 py-3 font-semibold"
            >
              Back
            </button>
          )}
          <div className="flex flex-1 flex-col">
            {step < STEPS.length - 1 ? (
              <PrimaryButton type="submit">Next</PrimaryButton>
            ) : (
              <PrimaryButton type="submit" disabled={!online || createMatch.isPending}>
                {createMatch.isPending ? 'Creating…' : 'Create match'}
              </PrimaryButton>
            )}
          </div>
        </div>
      </form>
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
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => onPick(side, event.target.value)}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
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
          className="text-brand self-start font-semibold disabled:opacity-60"
        >
          + Add team
        </button>
      </form>
    </div>
  );
}

function Choice({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`rounded-button border px-3 py-3 text-center font-semibold ${
        checked ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-surface'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

const NUMBER_FIELDS: { field: RulesField; label: string }[] = [
  { field: 'oversPerInnings', label: 'Overs per innings' },
  { field: 'playersPerSide', label: 'Players per side' },
  { field: 'wideRuns', label: 'Runs for a wide' },
  { field: 'noBallRuns', label: 'Runs for a no-ball' },
  { field: 'retireAtRuns', label: 'Batter retires at (empty = never)' },
];
const TOGGLE_FIELDS: { field: RulesField; label: string }[] = [
  { field: 'wideRebowled', label: 'Wide is bowled again' },
  { field: 'noBallRebowled', label: 'No-ball is bowled again' },
  { field: 'freeHitOnNoBall', label: 'Free hit after a no-ball' },
  { field: 'lastManStanding', label: 'Last man stands (bats alone)' },
];

function FormatStep({
  presetKey,
  rules,
  errors,
  summary,
  plan,
  onPreset,
  onRules,
}: {
  presetKey: PresetKey;
  rules: RulesForm;
  errors: Partial<Record<RulesField, string>>;
  summary: string | null;
  plan: ReturnType<typeof bowlingPlan>;
  onPreset: (key: PresetKey) => void;
  onRules: (rules: RulesForm) => void;
}) {
  const [open, setOpen] = useState(false);
  const showRules = open || Object.keys(errors).length > 0;

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-semibold">Format</legend>
        {PRESET_KEYS.map((key) => (
          <Choice
            key={key}
            name="preset"
            checked={presetKey === key}
            onChange={() => onPreset(key)}
          >
            {PRESETS[key].name}
          </Choice>
        ))}
      </fieldset>
      {summary && <p className="text-ink-muted text-sm">{summary}</p>}
      <button
        type="button"
        onClick={() => setOpen(!showRules)}
        aria-expanded={showRules}
        className="text-brand self-start font-semibold"
      >
        {showRules ? 'Hide rules' : 'Change rules'}
      </button>
      {showRules && (
        <div className="flex flex-col gap-3">
          {NUMBER_FIELDS.map(({ field, label }) => (
            <div key={field} className="flex flex-col gap-1">
              <TextField
                label={label}
                inputMode="numeric"
                value={rules[field] as string}
                onChange={(event) => onRules({ ...rules, [field]: event.target.value })}
                aria-invalid={Boolean(errors[field])}
              />
              <FormError message={errors[field] ?? null} />
              {field === 'playersPerSide' && (
                <BowlingLimit
                  rules={rules}
                  onRules={onRules}
                  errors={errors}
                  plan={plan}
                  playersPerSide={Number(rules.playersPerSide)}
                />
              )}
            </div>
          ))}
          {TOGGLE_FIELDS.map(({ field, label }) => (
            <label key={field} className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={rules[field] as boolean}
                onChange={(event) => onRules({ ...rules, [field]: event.target.checked })}
                className="size-5"
              />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

type AllowanceRow = RulesForm['bowlersAllowedMore'][number];

/**
 * One plain sentence per limit, e.g. 8 overs: "2 bowlers can bowl up to 2 overs each", "Every
 * other bowler: up to 1 over", then the split and how many bowlers that needs.
 */
function BowlingLimit({
  rules,
  onRules,
  errors,
  plan,
  playersPerSide,
}: {
  rules: RulesForm;
  onRules: (rules: RulesForm) => void;
  errors: Partial<Record<RulesField, string>>;
  plan: ReturnType<typeof bowlingPlan>;
  playersPerSide: number;
}) {
  const limited = rules.limitOvers;
  const rows = rules.bowlersAllowedMore;
  const setRows = (bowlersAllowedMore: AllowanceRow[]) => onRules({ ...rules, bowlersAllowedMore });
  const update = (index: number, change: Partial<AllowanceRow>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  // ICC-style default when turning the limit on: a fifth of the overs each.
  const defaultLimit = String(Math.max(1, Math.ceil((Number(rules.oversPerInnings) || 5) / 5)));
  const short = plan !== null && plan.bowlersNeeded > playersPerSide;
  const small = 'bg-surface border-line rounded-button w-14 border px-2 py-2 text-center';

  return (
    <fieldset className="border-line rounded-card mt-3 flex flex-col gap-3 border p-3">
      <legend className="px-1 text-sm font-semibold">Bowling limit</legend>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={limited}
          onChange={(event) =>
            onRules({
              ...rules,
              limitOvers: event.target.checked,
              maxOversPerBowler: rules.maxOversPerBowler.trim() || defaultLimit,
            })
          }
          className="size-5"
        />
        Limit how many overs a bowler can bowl
      </label>
      {limited && (
        <>
          {rows.map((row, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <input
                aria-label={`Row ${index + 1}: how many bowlers`}
                inputMode="numeric"
                value={row.bowlers}
                onChange={(event) => update(index, { bowlers: event.target.value })}
                className={small}
              />
              <span>{row.bowlers.trim() === '1' ? 'bowler can' : 'bowlers can'} bowl up to</span>
              <input
                aria-label={`Row ${index + 1}: up to how many overs`}
                inputMode="numeric"
                value={row.maxOvers}
                onChange={(event) => update(index, { maxOvers: event.target.value })}
                className={small}
              />
              <span>{row.bowlers.trim() === '1' ? 'overs' : 'overs each'}</span>
              <button
                type="button"
                onClick={() => setRows(rows.filter((_, i) => i !== index))}
                aria-label={`Remove row ${index + 1}`}
                className="text-ink-muted ml-auto text-sm font-semibold"
              >
                Remove
              </button>
            </div>
          ))}
          <FormError message={errors.bowlersAllowedMore ?? null} />
          {rows.length < 5 && (
            <button
              type="button"
              onClick={() =>
                setRows([
                  ...rows,
                  { bowlers: '1', maxOvers: String(Number(rules.maxOversPerBowler) + 1 || 2) },
                ])
              }
              className="text-brand self-start text-sm font-semibold"
            >
              + Let some bowlers bowl more
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span>{rows.length > 0 ? 'Every other bowler: up to' : 'Every bowler: up to'}</span>
            <input
              aria-label={
                rows.length > 0
                  ? 'Every other bowler: up to how many overs'
                  : 'Every bowler: up to how many overs'
              }
              inputMode="numeric"
              value={rules.maxOversPerBowler}
              onChange={(event) => onRules({ ...rules, maxOversPerBowler: event.target.value })}
              className={small}
            />
            <span>{rules.maxOversPerBowler.trim() === '1' ? 'over' : 'overs'}</span>
          </div>
          <FormError message={errors.maxOversPerBowler ?? null} />
          {plan && (
            <p className={short ? 'text-wicket text-sm' : 'text-ink-muted text-sm'}>
              {plan.text} You need at least {plan.bowlersNeeded} bowlers
              {short ? `, but a team has only ${playersPerSide} players.` : '.'}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

function XiStep({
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
  const addPlayer = useAddPlayer(teamId);
  const online = useOnline();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const squad = (team.data?.squad ?? []).filter((player) => !unavailable.includes(player.id));
  const picked = squad.filter((player) => xi.playerIds.includes(player.id));

  const toggle = (id: string) => {
    const playerIds = xi.playerIds.includes(id)
      ? xi.playerIds.filter((other) => other !== id)
      : [...xi.playerIds, id];
    onChange({
      playerIds,
      captainId: xi.captainId && playerIds.includes(xi.captainId) ? xi.captainId : null,
      keeperId: xi.keeperId && playerIds.includes(xi.keeperId) ? xi.keeperId : null,
    });
  };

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

  if (team.isPending) return <p className="text-ink-muted">Loading squad…</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted text-sm" aria-live="polite">
        {xi.playerIds.length} of {size} picked
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Players</legend>
        {squad.length === 0 && <p className="text-ink-muted">No players in this squad yet.</p>}
        {squad.map((player) => (
          <label
            key={player.id}
            className="bg-surface border-line rounded-card flex items-center gap-3 border p-3"
          >
            <input
              type="checkbox"
              checked={xi.playerIds.includes(player.id)}
              onChange={() => toggle(player.id)}
              className="size-5"
            />
            {player.name}
          </label>
        ))}
      </fieldset>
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
          className="text-brand self-start font-semibold disabled:opacity-60"
        >
          + Add player
        </button>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Captain
        <select
          value={xi.captainId ?? ''}
          onChange={(event) => onChange({ ...xi, captainId: event.target.value || null })}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">Choose the captain</option>
          {picked.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Keeper
        <select
          value={xi.keeperId ?? ''}
          onChange={(event) => onChange({ ...xi, keeperId: event.target.value || null })}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">No keeper</option>
          {picked.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function TossStep({
  names,
  toss,
  onToss,
  visibility,
  onVisibility,
  ground,
  onGround,
}: {
  names: Record<Side, string>;
  toss: Partial<Toss>;
  onToss: (toss: Partial<Toss>) => void;
  visibility: 'public' | 'private';
  onVisibility: (visibility: 'public' | 'private') => void;
  ground: string;
  onGround: (ground: string) => void;
}) {
  const winner = toss.winner;
  const choice = toss.choice;
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-semibold">Who won the toss?</legend>
        {(['home', 'away'] as const).map((side) => (
          <Choice
            key={side}
            name="toss-winner"
            checked={winner === side}
            onChange={() => onToss({ ...toss, winner: side })}
          >
            {names[side]}
          </Choice>
        ))}
      </fieldset>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-semibold">They chose to</legend>
        <Choice
          name="toss-choice"
          checked={choice === 'bat'}
          onChange={() => onToss({ ...toss, choice: 'bat' })}
        >
          Bat
        </Choice>
        <Choice
          name="toss-choice"
          checked={choice === 'bowl'}
          onChange={() => onToss({ ...toss, choice: 'bowl' })}
        >
          Bowl
        </Choice>
      </fieldset>
      {winner && choice && (
        <p className="text-score font-semibold">
          {names[battingFirst({ winner, choice })]} bat first.
        </p>
      )}
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-semibold">Who can watch?</legend>
        <Choice
          name="visibility"
          checked={visibility === 'public'}
          onChange={() => onVisibility('public')}
        >
          Anyone with the link
        </Choice>
        <Choice
          name="visibility"
          checked={visibility === 'private'}
          onChange={() => onVisibility('private')}
        >
          Only me
        </Choice>
      </fieldset>
      <TextField
        label="Ground (optional)"
        value={ground}
        onChange={(event) => onGround(event.target.value)}
        autoComplete="off"
      />
    </div>
  );
}
