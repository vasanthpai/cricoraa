import { PRESETS, type PresetKey } from '@cricoraa/schema';
import { useId, useState, type ReactNode } from 'react';
import { FormError, TextField } from '../teams/fields';
import type { bowlingPlan } from './setup';
import {
  battingFirst,
  NO_XI,
  sameXi,
  selectAll,
  togglePlayer,
  xiFromLast,
  type OnTie,
  type RulesField,
  type RulesForm,
  type Side,
  type Toss,
  type XiSelection,
} from './setup';

/** Steps shared by quick match setup and tournaments: format, playing XI and toss. */

const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];

export function Choice({
  name,
  checked,
  onChange,
  hint,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  /** A second line, e.g. "8 overs · 8 a side". Read as the radio's description, not its name. */
  hint?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label
      className={`bg-surface rounded-button has-focus-visible:outline-brand relative flex cursor-pointer flex-col gap-0.5 border-2 px-3 py-3 font-semibold has-focus-visible:outline-2 ${
        checked ? 'border-brand border-l-[6px]' : 'border-line'
      } ${hint ? 'text-left' : 'text-center'}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        aria-labelledby={`${id}-name`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
      <span id={`${id}-name`} className={hint ? 'font-display text-lg font-bold uppercase' : ''}>
        {children}
      </span>
      {hint && (
        <span id={`${id}-hint`} className="text-ink-muted text-sm font-normal">
          {hint}
        </span>
      )}
    </label>
  );
}

/** The band at the top of a setup flow: what it is, the step's name and every step. */
export function SetupBand({
  flow,
  steps,
  step,
  title,
}: {
  flow: string;
  steps: readonly string[];
  step: number;
  title: string;
}) {
  return (
    <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-3 overflow-hidden">
      <span
        aria-hidden="true"
        className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
      />
      <p className="bg-accent text-accent-ink font-display relative self-start px-2 py-0.5 text-sm font-bold tracking-wider uppercase">
        {flow} · step {step + 1} of {steps.length}
      </p>
      <h1 className="font-display relative text-4xl leading-none font-extrabold tracking-wide uppercase">
        {title}
      </h1>
      <ol aria-label="Steps" className="relative flex flex-wrap gap-x-4 gap-y-2">
        {steps.map((name, index) => (
          <li
            key={name}
            aria-current={index === step ? 'step' : undefined}
            className="font-display flex items-center gap-2 text-sm font-bold tracking-wide uppercase"
          >
            <span
              aria-hidden="true"
              className={`flex size-6 items-center justify-center ${
                index < step
                  ? 'bg-panel-four text-panel'
                  : index === step
                    ? 'bg-brand text-brand-ink'
                    : 'border-panel-muted text-panel-muted border-2'
              }`}
            >
              {index < step ? '✓' : index + 1}
            </span>
            <span className={index === step ? 'sr-only lg:not-sr-only' : 'text-panel-muted'}>
              {name}
              {index < step && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        ))}
      </ol>
    </header>
  );
}

/** Back and Next under a setup step. */
export function SetupButtons({
  onBack,
  children,
}: {
  onBack: (() => void) | null;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="border-line rounded-button font-display border-2 px-5 py-3 text-lg font-bold tracking-wide uppercase"
        >
          Back
        </button>
      )}
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}

/** A tick box drawn as a switch. Still a checkbox, so it reads and works like one. */
export const SWITCH =
  'bg-line checked:bg-brand before:bg-surface focus-visible:outline-brand relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:transition-transform checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2';

/** A whole number with − and + either side, typed or tapped. */
function Stepper({
  label,
  value,
  onChange,
  invalid,
  min,
  empty,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  min: number;
  /** Where + starts from when the field is empty and empty means "never". */
  empty?: number;
}) {
  const id = useId();
  const n = Number(value);
  const typed = value.trim() !== '' && Number.isInteger(n);
  const less = () => {
    if (!typed) return;
    if (n - 1 >= min) onChange(String(n - 1));
    else if (empty !== undefined) onChange('');
  };
  const more = () => onChange(typed ? String(n + 1) : String(empty ?? min));
  const button =
    'text-brand hover:bg-surface-muted flex w-10 items-center justify-center text-xl font-bold disabled:opacity-40';
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <span className="border-line bg-surface-muted flex shrink-0 border">
        <button
          type="button"
          onClick={less}
          disabled={!typed || (n <= min && empty === undefined)}
          aria-label="Decrease"
          aria-controls={id}
          className={button}
        >
          −
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          className="bg-surface font-score w-14 py-2 text-center text-lg font-bold"
        />
        <button
          type="button"
          onClick={more}
          aria-label="Increase"
          aria-controls={id}
          className={button}
        >
          +
        </button>
      </span>
    </div>
  );
}

const NUMBER_FIELDS: { field: RulesField; label: string; min: number; empty?: number }[] = [
  { field: 'oversPerInnings', label: 'Overs per innings', min: 1 },
  { field: 'playersPerSide', label: 'Players per side', min: 2 },
  { field: 'wideRuns', label: 'Runs for a wide', min: 0 },
  { field: 'noBallRuns', label: 'Runs for a no-ball', min: 0 },
  { field: 'retireAtRuns', label: 'Batter retires at (empty = never)', min: 1, empty: 25 },
];
const TOGGLE_FIELDS: { field: RulesField; label: string }[] = [
  { field: 'wideRebowled', label: 'Wide is bowled again' },
  { field: 'noBallRebowled', label: 'No-ball is bowled again' },
  { field: 'freeHitOnNoBall', label: 'Free hit after a no-ball' },
  { field: 'lastManStanding', label: 'Last man stands (bats alone)' },
];

const ON_TIE: { value: OnTie; label: string; hint: string }[] = [
  {
    value: 'ask',
    label: 'The scorer chooses',
    hint: 'Super over, tie or coin toss, decided at the ground',
  },
  { value: 'superOver', label: 'Super over', hint: 'Another if the super over is tied' },
  { value: 'tie', label: 'Match tied', hint: 'Both sides share the points' },
];

export function FormatStep({
  presetKey,
  rules,
  errors,
  summary,
  plan,
  onPreset,
  onRules,
  titled = false,
}: {
  presetKey: PresetKey;
  rules: RulesForm;
  errors: Partial<Record<RulesField, string>>;
  summary: string | null;
  plan: ReturnType<typeof bowlingPlan>;
  onPreset: (key: PresetKey) => void;
  onRules: (rules: RulesForm) => void;
  /** Section titles, when it is a whole step rather than part of a stage. */
  titled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A tournament's structure can show several formats at once.
  const radioName = useId();
  const showRules = open || Object.keys(errors).length > 0;
  const row = 'flex flex-col gap-1 px-4 py-3';

  return (
    // Side by side only where the step itself is wide, not inside a stage card.
    <div className="@container">
      <div className="grid gap-6 @3xl:grid-cols-2 @3xl:items-start">
        <div className="flex flex-col gap-3">
          {titled && <h2 className="text-lg font-bold">Pick a format</h2>}
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className={titled ? 'sr-only' : 'mb-2 text-sm font-semibold'}>Format</legend>
            {PRESET_KEYS.map((key) => (
              <Choice
                key={key}
                name={radioName}
                checked={presetKey === key}
                onChange={() => onPreset(key)}
                hint={presetHint(key)}
              >
                {PRESETS[key].name}
              </Choice>
            ))}
          </fieldset>
        </div>
        <div className="flex flex-col gap-3">
          {titled && <h2 className="text-lg font-bold">Your local rules</h2>}
          <div className="bg-surface border-line rounded-card divide-line divide-y border">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              {summary && <p className="text-ink-muted flex-1 text-sm">{summary}</p>}
              <button
                type="button"
                onClick={() => setOpen(!showRules)}
                aria-expanded={showRules}
                className="text-brand font-display font-bold tracking-wide uppercase"
              >
                {showRules ? 'Hide rules' : 'Change rules'}
              </button>
            </div>
            {showRules && (
              <>
                {NUMBER_FIELDS.map(({ field, label, min, empty }) => (
                  <div key={field} className={row}>
                    <Stepper
                      label={label}
                      value={rules[field] as string}
                      onChange={(value) => onRules({ ...rules, [field]: value })}
                      invalid={Boolean(errors[field])}
                      min={min}
                      empty={empty}
                    />
                    <FormError message={errors[field] ?? null} />
                  </div>
                ))}
                <BowlingLimit
                  rules={rules}
                  onRules={onRules}
                  errors={errors}
                  plan={plan}
                  playersPerSide={Number(rules.playersPerSide)}
                />
                {TOGGLE_FIELDS.map(({ field, label }) => (
                  <label
                    key={field}
                    className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 font-semibold"
                  >
                    {label}
                    <input
                      type="checkbox"
                      checked={rules[field] as boolean}
                      onChange={(event) => onRules({ ...rules, [field]: event.target.checked })}
                      className={SWITCH}
                    />
                  </label>
                ))}
                <fieldset className={row}>
                  <legend className="float-left mb-2 w-full font-semibold">
                    When scores are level
                  </legend>
                  <div className="flex flex-col gap-2">
                    {ON_TIE.map(({ value, label, hint }) => (
                      <Choice
                        key={value}
                        name={`${radioName}-tie`}
                        checked={rules.onTie === value}
                        onChange={() => onRules({ ...rules, onTie: value })}
                        hint={hint}
                      >
                        {label}
                      </Choice>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
          </div>
          {titled && <p className="text-ink-muted text-sm">Every ball follows these rules.</p>}
        </div>
      </div>
    </div>
  );
}

/** "8 overs · 8 a side" under each format's name. */
function presetHint(key: PresetKey): string {
  const preset = PRESETS[key];
  const overs = preset.oversPerInnings === null ? 'Any overs' : `${preset.oversPerInnings} overs`;
  return `${overs} · ${preset.playersPerSide} a side`;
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
    <fieldset className="flex flex-col gap-3 px-4 py-3">
      <legend className="sr-only">Bowling limit</legend>
      <label className="flex cursor-pointer items-center justify-between gap-3 font-semibold">
        Limit how many overs a bowler can bowl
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
          className={SWITCH}
        />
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
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span>
              A part over counts as a whole over
              <span className="text-ink-muted block text-sm">
                {rules.partOverCountsAsOver
                  ? 'A bowler who is replaced mid-over, or finishes one, has used an over.'
                  : 'Balls count instead: a bowler may bowl only as many balls as their overs allow.'}
              </span>
            </span>
            <input
              type="checkbox"
              checked={rules.partOverCountsAsOver}
              onChange={(event) =>
                onRules({ ...rules, partOverCountsAsOver: event.target.checked })
              }
              className={SWITCH}
            />
          </label>
        </>
      )}
    </fieldset>
  );
}

/**
 * Pick a playing XI, captain and keeper from a list of players. `children` sits under the list
 * (quick match setup puts "Add a player to the squad" there).
 */
export function XiPicker({
  players,
  captainId = null,
  loading = false,
  xi,
  onChange,
  size,
  unavailable = [],
  lastXi = null,
  children,
}: {
  players: { id: string; name: string }[];
  /** The team's usual captain, if it has one. */
  captainId?: string | null;
  loading?: boolean;
  xi: XiSelection;
  onChange: (xi: XiSelection) => void;
  size: number;
  unavailable?: string[];
  /** The XI of the team's last match, for "Same XI as last match". */
  lastXi?: XiSelection | null;
  children?: ReactNode;
}) {
  const squad = players.filter((player) => !unavailable.includes(player.id));
  const picked = squad.filter((player) => xi.playerIds.includes(player.id));
  const available = squad.map((player) => player.id);
  const fromLast = lastXi ? xiFromLast(lastXi, available, size) : null;
  const all = selectAll(xi, available, size, captainId);
  const shortcuts = [
    fromLast && !sameXi(fromLast, xi) && { label: 'Same XI as last match', xi: fromLast },
    all && xi.playerIds.length < size && { label: 'Select all', xi: all },
    xi.playerIds.length > 0 && { label: 'Clear', xi: NO_XI },
  ].filter((shortcut): shortcut is { label: string; xi: XiSelection } => !!shortcut);

  if (loading) return <p className="text-ink-muted">Loading squad…</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="font-display text-lg font-bold uppercase" aria-live="polite">
        <span className="font-score text-brand text-2xl">{xi.playerIds.length}</span> of {size}{' '}
        picked
      </p>
      {shortcuts.length > 0 && (
        <div role="group" aria-label="Quick picks" className="flex flex-wrap gap-2">
          {shortcuts.map((shortcut) => (
            <button
              key={shortcut.label}
              type="button"
              onClick={() => onChange(shortcut.xi)}
              className="border-line bg-surface rounded-button border-2 px-3 py-2 font-semibold"
            >
              {shortcut.label}
            </button>
          ))}
        </div>
      )}
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Players</legend>
        {squad.length === 0 && <p className="text-ink-muted">No players in this squad yet.</p>}
        {squad.map((player) => (
          <label
            key={player.id}
            className="bg-surface border-line rounded-card has-checked:border-brand flex cursor-pointer items-center gap-3 border-2 p-3 font-semibold has-checked:border-l-[6px]"
          >
            <input
              type="checkbox"
              checked={xi.playerIds.includes(player.id)}
              onChange={() => onChange(togglePlayer(xi, player.id, captainId))}
              className="size-5"
            />
            {player.name}
          </label>
        ))}
      </fieldset>
      {children}
      <label className="text-ink-muted flex flex-col gap-1 text-sm font-bold tracking-wide uppercase">
        Captain
        <select
          value={xi.captainId ?? ''}
          onChange={(event) => onChange({ ...xi, captainId: event.target.value || null })}
          className="bg-surface border-line rounded-button text-ink border-2 px-3 py-3 text-base font-normal tracking-normal normal-case"
        >
          <option value="">Choose the captain</option>
          {picked.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-ink-muted flex flex-col gap-1 text-sm font-bold tracking-wide uppercase">
        Keeper
        <select
          value={xi.keeperId ?? ''}
          onChange={(event) => onChange({ ...xi, keeperId: event.target.value || null })}
          className="bg-surface border-line rounded-button text-ink border-2 px-3 py-3 text-base font-normal tracking-normal normal-case"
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

export function TossStep({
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
  /** Quick matches choose these here; tournament fixtures take the tournament's. */
  visibility?: 'public' | 'private';
  onVisibility?: (visibility: 'public' | 'private') => void;
  ground?: string;
  onGround?: (ground: string) => void;
}) {
  const winner = toss.winner;
  const choice = toss.choice;
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="font-display mb-2 text-lg font-bold uppercase">Who won the toss?</legend>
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
        <legend className="font-display mb-2 text-lg font-bold uppercase">They chose to</legend>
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
        <p className="bg-panel text-panel-ink rounded-card font-display px-4 py-3 text-xl font-bold">
          {names[battingFirst({ winner, choice })]} bat first.
        </p>
      )}
      {visibility && onVisibility && (
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="font-display mb-2 text-lg font-bold uppercase">Who can watch?</legend>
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
      )}
      {ground !== undefined && onGround && (
        <TextField
          label="Ground (optional)"
          value={ground}
          onChange={(event) => onGround(event.target.value)}
          autoComplete="off"
        />
      )}
    </div>
  );
}
