import {
  getPreset,
  PlayingConditionsSchema,
  type PlayingConditions,
  type PresetKey,
} from '@cricoraa/schema';

export type Side = 'home' | 'away';
export type Toss = { winner: Side; choice: 'bat' | 'bowl' };

/**
 * The rules a scorer can change in quick match setup, as form values. Numbers stay strings
 * while typing; empty optional limits mean "off".
 */
export type RulesForm = {
  oversPerInnings: string;
  playersPerSide: string;
  maxOversPerBowler: string;
  wideRuns: string;
  noBallRuns: string;
  wideRebowled: boolean;
  noBallRebowled: boolean;
  freeHitOnNoBall: boolean;
  lastManStanding: boolean;
  retireAtRuns: string;
  /** "1 bowler up to 2 overs" rows (local 2+1+1+1 rules). */
  bowlersAllowedMore: { bowlers: string; maxOvers: string }[];
};
export type RulesField = keyof RulesForm;

const text = (value: number | null) => (value === null ? '' : String(value));

export function rulesFormFor(presetKey: PresetKey): RulesForm {
  const preset = getPreset(presetKey);
  return {
    oversPerInnings: text(preset.oversPerInnings),
    playersPerSide: text(preset.playersPerSide),
    maxOversPerBowler: text(preset.maxOversPerBowler),
    wideRuns: text(preset.extras.wideRuns),
    noBallRuns: text(preset.extras.noBallRuns),
    wideRebowled: preset.extras.wideRebowled,
    noBallRebowled: preset.extras.noBallRebowled,
    freeHitOnNoBall: preset.extras.freeHitOnNoBall,
    lastManStanding: preset.lastManStanding,
    retireAtRuns: text(preset.retirement.retireAtRuns),
    bowlersAllowedMore: preset.bowlersAllowedMore.map((row) => ({
      bowlers: text(row.bowlers),
      maxOvers: text(row.maxOvers),
    })),
  };
}

/** Whole numbers only; anything else becomes NaN so the schema rejects it. */
function whole(value: string): number {
  return /^\s*-?\d+\s*$/.test(value) ? Number(value) : Number.NaN;
}
const optionalWhole = (value: string) => (value.trim() === '' ? null : whole(value));

const FIELD_MESSAGES: Partial<Record<RulesField, string>> = {
  oversPerInnings: 'Overs: 1 to 50.',
  playersPerSide: 'Players per side: 2 to 11.',
  maxOversPerBowler: 'Overs per bowler: 1 or more, or leave empty.',
  wideRuns: 'Runs for a wide: 0, 1 or 2.',
  noBallRuns: 'Runs for a no-ball: 0, 1 or 2.',
  retireAtRuns: 'Retire at: 1 run or more, or leave empty.',
  bowlersAllowedMore: 'Enter how many bowlers, and up to how many overs.',
};

export type ConditionsResult =
  | { ok: true; value: PlayingConditions }
  | { ok: false; errors: Partial<Record<RulesField, string>> };

/** The preset with the scorer's changes, validated by the Playing Conditions schema. */
export function conditionsFrom(presetKey: PresetKey, form: RulesForm): ConditionsResult {
  const preset = getPreset(presetKey);
  const oversPerInnings = whole(form.oversPerInnings);
  const edited = {
    ...preset,
    oversPerInnings,
    playersPerSide: whole(form.playersPerSide),
    maxOversPerBowler: optionalWhole(form.maxOversPerBowler),
    extras: {
      ...preset.extras,
      wideRuns: whole(form.wideRuns),
      noBallRuns: whole(form.noBallRuns),
      wideRebowled: form.wideRebowled,
      noBallRebowled: form.noBallRebowled,
      freeHitOnNoBall: form.freeHitOnNoBall,
    },
    lastManStanding: form.lastManStanding,
    retirement: { ...preset.retirement, retireAtRuns: optionalWhole(form.retireAtRuns) },
    bowlersAllowedMore: form.bowlersAllowedMore.map((row) => ({
      bowlers: whole(row.bowlers),
      maxOvers: whole(row.maxOvers),
    })),
    // A powerplay past the last over would skew phase statistics.
    powerplays: Number.isInteger(oversPerInnings)
      ? preset.powerplays
          .filter((phase) => phase.fromOver <= oversPerInnings)
          .map((phase) => ({ ...phase, toOver: Math.min(phase.toOver, oversPerInnings) }))
      : preset.powerplays,
  };
  const custom = JSON.stringify(edited) !== JSON.stringify(preset);

  const parsed = PlayingConditionsSchema.safeParse({
    ...edited,
    name: custom ? `${preset.name} (custom)` : preset.name,
  });
  if (parsed.success) return { ok: true, value: parsed.data };

  const errors: Partial<Record<RulesField, string>> = {};
  for (const issue of parsed.error.issues) {
    // Allowance rows report as one field: ['bowlersAllowedMore', 0, 'maxOvers'].
    const field = (
      issue.path[0] === 'bowlersAllowedMore' ? issue.path[0] : issue.path.at(-1)
    ) as RulesField;
    const message = issue.code === 'custom' ? issue.message : FIELD_MESSAGES[field];
    if (message && !errors[field]) errors[field] = message;
  }
  return { ok: false, errors };
}

export type XiSelection = {
  playerIds: string[];
  captainId: string | null;
  keeperId: string | null;
};

/** Why this playing XI can't be used yet, or `null`. A keeper is optional (box, tennis-ball). */
export function xiProblem(xi: XiSelection, playersPerSide: number): string | null {
  if (xi.playerIds.length !== playersPerSide) {
    return `Pick ${playersPerSide} players (${xi.playerIds.length} picked).`;
  }
  if (!xi.captainId || !xi.playerIds.includes(xi.captainId)) return 'Choose a captain.';
  if (xi.keeperId && !xi.playerIds.includes(xi.keeperId)) {
    return 'Choose a keeper from the players picked.';
  }
  return null;
}

/** A player in both squads can only play for one side. Returns the first clash, or `null`. */
export function xisClash(home: string[], away: string[]): string | null {
  return home.find((id) => away.includes(id)) ?? null;
}

export function battingFirst(toss: Toss): Side {
  if (toss.choice === 'bat') return toss.winner;
  return toss.winner === 'home' ? 'away' : 'home';
}

/** "8 overs · 8 a side · 2 overs per bowler · retire at 30" */
export function describeConditions(c: PlayingConditions): string {
  const parts = [
    c.oversPerInnings === null ? 'Unlimited overs' : `${c.oversPerInnings} overs`,
    `${c.playersPerSide} a side`,
  ];
  if (c.maxOversPerBowler !== null) {
    const more = c.bowlersAllowedMore
      .map(
        ({ bowlers, maxOvers }) =>
          `${bowlers} ${bowlers === 1 ? 'bowler' : 'bowlers'} up to ${maxOvers}`,
      )
      .join(', ');
    parts.push(
      `${c.maxOversPerBowler} ${c.maxOversPerBowler === 1 ? 'over' : 'overs'} per bowler` +
        (more ? ` (${more})` : ''),
    );
  }
  if (c.lastManStanding) parts.push('last man stands');
  if (c.retirement.retireAtRuns !== null) parts.push(`retire at ${c.retirement.retireAtRuns}`);
  return parts.join(' · ');
}
