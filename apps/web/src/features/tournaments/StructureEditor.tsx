import { STRUCTURE_PRESETS, type PresetKey, type StructurePresetKey } from '@cricoraa/schema';
import type { ReactNode } from 'react';
import { bowlingPlan, conditionsFrom, describeConditions, rulesFormFor } from '../matches/setup';
import { Choice, FormatStep } from '../matches/setup-steps';
import { FormError, TextField } from '../teams/fields';
import { STRUCTURE_LABEL } from './labels';
import {
  formFromPreset,
  stageSummary,
  teamCountWarning,
  throughFrom,
  withGroupCount,
  withStageAdded,
  type StageForm,
} from './structure';

const PRESET_KEYS = Object.keys(STRUCTURE_PRESETS) as StructurePresetKey[];
/** The schema's limits (tournament-structure.ts). */
const MAX_STAGES = 5;
const MAX_GROUPS = 8;

/** Pick a ready-made structure. Picking one replaces the stages below it. */
export function StructurePresets({
  picked,
  onPick,
  titled = false,
}: {
  picked: StructurePresetKey | null;
  onPick: (key: StructurePresetKey, form: StageForm[]) => void;
  titled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {titled && <h2 className="text-lg font-bold">How it’s played</h2>}
      <fieldset className="flex flex-col gap-2">
        <legend className={titled ? 'sr-only' : 'mb-2 text-sm font-semibold'}>Start from</legend>
        {PRESET_KEYS.map((key) => (
          <label
            key={key}
            className={`rounded-card bg-surface has-focus-visible:outline-brand relative flex cursor-pointer gap-3 border-2 p-3 has-focus-visible:outline-2 ${
              picked === key ? 'border-brand border-l-[6px]' : 'border-line'
            }`}
          >
            <input
              type="radio"
              name="structure"
              checked={picked === key}
              onChange={() => onPick(key, formFromPreset(key))}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <span className="flex flex-col gap-1">
              <span className="font-display text-lg font-bold uppercase">
                {STRUCTURE_LABEL[key].title}
              </span>
              <span className="text-ink-muted text-sm">{STRUCTURE_LABEL[key].detail}</span>
              <StructureDiagram presetKey={key} />
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** League rounds in blue, knockout rounds in yellow, each as long as it takes. */
const DIAGRAM: Record<StructurePresetKey, { width: string; knockout: boolean }[]> = {
  league: [{ width: 'w-32', knockout: false }],
  leagueFinals: [
    { width: 'w-32', knockout: false },
    { width: 'w-8', knockout: true },
  ],
  groupsKnockouts: [
    { width: 'w-14', knockout: false },
    { width: 'w-14', knockout: false },
    { width: 'w-8', knockout: true },
    { width: 'w-4', knockout: true },
  ],
  secondRound: [
    { width: 'w-10', knockout: false },
    { width: 'w-10', knockout: false },
    { width: 'w-10', knockout: false },
    { width: 'w-10', knockout: false },
    { width: 'w-10', knockout: false },
    { width: 'w-10', knockout: false },
    { width: 'w-8', knockout: true },
    { width: 'w-4', knockout: true },
  ],
  playoffs: [
    { width: 'w-32', knockout: false },
    { width: 'w-6', knockout: true },
    { width: 'w-6', knockout: true },
    { width: 'w-4', knockout: true },
  ],
  straightKnockout: [
    { width: 'w-16', knockout: true },
    { width: 'w-8', knockout: true },
    { width: 'w-4', knockout: true },
  ],
};

function StructureDiagram({ presetKey }: { presetKey: StructurePresetKey }) {
  return (
    <span aria-hidden="true" className="mt-1 flex gap-1">
      {DIAGRAM[presetKey].map((block, index) => (
        <span
          key={index}
          className={`h-2.5 ${block.width} ${block.knockout ? 'bg-accent' : 'bg-brand'}`}
        />
      ))}
    </span>
  );
}

/** Every stage in order, each one changeable. */
export function StructureEditor({
  form,
  onChange,
  problems,
  teamCount,
  defaultPreset,
  locked = () => false,
}: {
  form: StageForm[];
  onChange: (form: StageForm[]) => void;
  problems: ReadonlyMap<number, string>;
  teamCount: number;
  /** The tournament's format, where a stage's own format starts from. */
  defaultPreset: PresetKey;
  /** Stages with matches keep their groups and rounds. */
  locked?: (stage: StageForm) => boolean;
}) {
  const hasKnockout = form.some((s) => s.kind === 'knockout');
  const warning = teamCountWarning(form, teamCount);
  const replace = (index: number, stage: StageForm) =>
    onChange(form.map((s, i) => (i === index ? stage : s)));

  return (
    <div className="flex flex-col gap-4">
      {warning && (
        <p role="status" className="bg-surface-muted rounded-card px-4 py-3 text-sm">
          {warning}
        </p>
      )}
      <ol className="flex flex-col gap-4">
        {form.map((stage, i) => (
          <StageCard
            key={stage.key}
            stage={stage}
            number={i + 1}
            summary={stageSummary(form, i, teamCount)}
            problem={problems.get(i) ?? null}
            teamsIn={i === 0 ? teamCount : throughFrom(form, i - 1)}
            isLast={i === form.length - 1}
            through={throughFrom(form, i)}
            locked={locked(stage)}
            defaultPreset={defaultPreset}
            onChange={(changed) => replace(i, changed)}
            // The first stage stays: something has to be played.
            onRemove={
              i > 0 && !locked(stage) ? () => onChange(form.filter((s) => s !== stage)) : null
            }
          />
        ))}
      </ol>
      {form.length < MAX_STAGES && (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={() => onChange(withStageAdded(form, 'league'))}
            className="text-brand font-semibold"
          >
            + Add a round of groups
          </button>
          {!hasKnockout && (
            <button
              type="button"
              onClick={() => onChange(withStageAdded(form, 'knockout'))}
              className="text-brand font-semibold"
            >
              + Add a knockout
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function StageCard({
  stage,
  number,
  summary,
  problem,
  teamsIn,
  isLast,
  through,
  locked,
  defaultPreset,
  onChange,
  onRemove,
}: {
  stage: StageForm;
  number: number;
  summary: string;
  problem: string | null;
  teamsIn: number;
  isLast: boolean;
  through: number;
  locked: boolean;
  defaultPreset: PresetKey;
  onChange: (stage: StageForm) => void;
  onRemove: (() => void) | null;
}) {
  return (
    <li
      aria-label={`Stage ${number}`}
      className="bg-surface border-line rounded-card flex flex-col gap-4 border p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-ink-muted text-sm">
          Stage {number} · {stage.kind === 'league' ? 'league' : 'knockout'}
        </span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-wicket text-sm font-semibold">
            Remove stage
          </button>
        )}
      </div>
      <TextField
        label="Stage name"
        value={stage.name}
        onChange={(event) => onChange({ ...stage, name: event.target.value })}
        autoComplete="off"
      />
      {stage.kind === 'league' ? (
        <LeagueFields
          stage={stage}
          isFirst={number === 1}
          isLast={isLast}
          through={through}
          locked={locked}
          onChange={onChange}
        />
      ) : (
        <KnockoutFields
          stage={stage}
          isFirst={number === 1}
          teamsIn={teamsIn}
          locked={locked}
          onChange={onChange}
        />
      )}
      <p className="text-ink-muted text-sm">{summary}</p>
      <StageFormat stage={stage} defaultPreset={defaultPreset} onChange={onChange} />
      <FormError message={problem} />
    </li>
  );
}

function LeagueFields({
  stage,
  isFirst,
  isLast,
  through,
  locked,
  onChange,
}: {
  stage: StageForm;
  isFirst: boolean;
  isLast: boolean;
  through: number;
  locked: boolean;
  onChange: (stage: StageForm) => void;
}) {
  const groups = stage.groups.length;
  return (
    <>
      {locked ? (
        <p className="text-ink-muted text-sm">
          This stage has matches, so its groups and rounds can’t change. Remove the matches first.
        </p>
      ) : (
        <>
          <Select
            label="Groups"
            value={groups}
            onChange={(count) => onChange(withGroupCount(stage, count))}
            options={range(1, MAX_GROUPS).map((n) => [n, n === 1 ? 'One table for all' : `${n}`])}
          />
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-2 text-sm font-semibold">Each pair of teams plays</legend>
            <Choice
              name={`rounds-${stage.key}`}
              checked={stage.rounds === 1}
              onChange={() => onChange({ ...stage, rounds: 1 })}
            >
              Once
            </Choice>
            <Choice
              name={`rounds-${stage.key}`}
              checked={stage.rounds === 2}
              onChange={() => onChange({ ...stage, rounds: 2 })}
            >
              Twice
            </Choice>
          </fieldset>
          {!isFirst && (
            <Check
              checked={stage.carryOver}
              onChange={(carryOver) => onChange({ ...stage, carryOver })}
            >
              <span>
                Carry results over
                <span className="text-ink-muted block text-sm">
                  Teams that met in the stage before keep that result and don’t meet again.
                </span>
              </span>
            </Check>
          )}
        </>
      )}
      {groups > 1 && (
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 text-sm font-semibold">Group names</legend>
          {stage.groups.map((group, g) => (
            <input
              // Groups have no id until they are saved, and only change at the end of the list.
              key={g}
              aria-label={`Name of group ${g + 1}`}
              value={group.name}
              onChange={(event) =>
                onChange({
                  ...stage,
                  groups: stage.groups.map((other, i) =>
                    i === g ? { ...other, name: event.target.value } : other,
                  ),
                })
              }
              autoComplete="off"
              className="bg-surface border-line rounded-button min-w-0 border px-3 py-2"
            />
          ))}
        </fieldset>
      )}
      {!isLast && (
        <div className="flex flex-col gap-3">
          <Select
            label={groups > 1 ? 'Go through from each group' : 'Go through'}
            value={stage.perGroup}
            onChange={(perGroup) => onChange({ ...stage, perGroup })}
            options={range(groups > 1 ? 0 : 1, groups > 1 ? 8 : 16).map((n) => [
              n,
              n === 0 ? 'None' : `Top ${n}`,
            ])}
          />
          {groups > 1 && (
            <Select
              label="And the best next-placed teams"
              value={stage.bestNext}
              onChange={(bestNext) => onChange({ ...stage, bestNext })}
              options={range(0, groups - 1).map((n) => [n, n === 0 ? 'None' : `Best ${n}`])}
            />
          )}
          <p className="text-ink-muted text-sm">
            {through} {through === 1 ? 'team goes' : 'teams go'} through to the next stage.
          </p>
        </div>
      )}
    </>
  );
}

const NO_WINNER: Record<StageForm['ifTied'], string> = {
  superOver: 'Super over',
  higherPlaced: 'The team placed higher goes through',
  organizer: 'I decide who goes through',
};

function KnockoutFields({
  stage,
  isFirst,
  teamsIn,
  locked,
  onChange,
}: {
  stage: StageForm;
  isFirst: boolean;
  teamsIn: number;
  locked: boolean;
  onChange: (stage: StageForm) => void;
}) {
  return (
    <>
      {locked ? (
        <p className="text-ink-muted text-sm">
          This knockout has matches, so its type can’t change. Remove the matches first.
        </p>
      ) : (
        <>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-2 text-sm font-semibold">Type</legend>
            <Choice
              name={`format-${stage.key}`}
              checked={stage.format === 'bracket'}
              onChange={() => onChange({ ...stage, format: 'bracket' })}
            >
              Lose and out
            </Choice>
            <Choice
              name={`format-${stage.key}`}
              checked={stage.format === 'playoffs'}
              onChange={() => onChange({ ...stage, format: 'playoffs' })}
            >
              Playoffs (IPL style)
            </Choice>
          </fieldset>
          {stage.format === 'bracket' && (teamsIn >= 4 || stage.thirdPlace) && (
            <Check
              checked={stage.thirdPlace}
              onChange={(thirdPlace) => onChange({ ...stage, thirdPlace })}
            >
              Match for third place
            </Check>
          )}
        </>
      )}
      <Select
        label="If a match is tied"
        value={isFirst && stage.ifTied === 'higherPlaced' ? 'organizer' : stage.ifTied}
        onChange={(ifTied) => onChange({ ...stage, ifTied })}
        options={(['superOver', 'higherPlaced', 'organizer'] as const)
          // Nobody is placed higher before a straight knockout.
          .filter((key) => !isFirst || key !== 'higherPlaced')
          .map((key) => [key, NO_WINNER[key]])}
      />
      {isFirst ? (
        <p className="text-ink-muted text-sm">
          If rain leaves a match without a result, you decide who goes through.
        </p>
      ) : (
        <Select
          label="If there is no result (rain)"
          value={stage.ifNoResult}
          onChange={(ifNoResult) => onChange({ ...stage, ifNoResult })}
          options={(['higherPlaced', 'organizer'] as const).map((key) => [key, NO_WINNER[key]])}
        />
      )}
    </>
  );
}

/** A stage plays the tournament's format, or its own: say 6 overs in the groups, 8 in the final. */
function StageFormat({
  stage,
  defaultPreset,
  onChange,
}: {
  stage: StageForm;
  defaultPreset: PresetKey;
  onChange: (stage: StageForm) => void;
}) {
  const own = stage.conditions;
  const result = own && conditionsFrom(own.presetKey, own.rules);
  return (
    <>
      <Check
        checked={own !== null}
        onChange={(checked) =>
          onChange({
            ...stage,
            conditions: checked
              ? { presetKey: defaultPreset, rules: rulesFormFor(defaultPreset) }
              : null,
          })
        }
      >
        This stage has its own format
      </Check>
      {own && result && (
        <FormatStep
          presetKey={own.presetKey}
          rules={own.rules}
          errors={result.ok ? {} : result.errors}
          summary={result.ok ? describeConditions(result.value) : null}
          plan={result.ok ? bowlingPlan(result.value) : null}
          onPreset={(presetKey) =>
            onChange({ ...stage, conditions: { presetKey, rules: rulesFormFor(presetKey) } })
          }
          onRules={(rules) => onChange({ ...stage, conditions: { ...own, rules } })}
        />
      )}
    </>
  );
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(options[event.target.selectedIndex]![0])}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
      >
        {options.map(([n, text]) => (
          <option key={n} value={n}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5"
      />
      {children}
    </label>
  );
}
