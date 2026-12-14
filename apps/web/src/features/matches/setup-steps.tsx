import { PRESETS, type PresetKey } from '@cricoraa/schema';
import { useId, useState, type ReactNode } from 'react';
import { FormError, TextField } from '../teams/fields';
import type { bowlingPlan } from './setup';
import {
  battingFirst,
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

export function FormatStep({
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
  // A tournament's structure can show several formats at once.
  const radioName = useId();
  const showRules = open || Object.keys(errors).length > 0;

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-semibold">Format</legend>
        {PRESET_KEYS.map((key) => (
          <Choice
            key={key}
            name={radioName}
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

/**
 * Pick a playing XI, captain and keeper from a list of players. `children` sits under the list
 * (quick match setup puts "Add a player to the squad" there).
 */
export function XiPicker({
  players,
  loading = false,
  xi,
  onChange,
  size,
  unavailable = [],
  children,
}: {
  players: { id: string; name: string }[];
  loading?: boolean;
  xi: XiSelection;
  onChange: (xi: XiSelection) => void;
  size: number;
  unavailable?: string[];
  children?: ReactNode;
}) {
  const squad = players.filter((player) => !unavailable.includes(player.id));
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

  if (loading) return <p className="text-ink-muted">Loading squad…</p>;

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
      {children}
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
      {visibility && onVisibility && (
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
