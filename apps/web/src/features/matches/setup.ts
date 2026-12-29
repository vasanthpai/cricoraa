import {
  getPreset,
  PRESETS,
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
  /** The bowling limit tick box. Separate from the number, which is empty while retyping. */
  limitOvers: boolean;
  /** "1 bowler up to 2 overs" rows (local 2+1+1+1 rules). */
  bowlersAllowedMore: { bowlers: string; maxOvers: string }[];
  /** A bowler who bowls part of an over has used a whole over of their limit. */
  partOverCountsAsOver: boolean;
  /** When scores are level: ask the scorer then, play a super over, or call it a tie. */
  onTie: OnTie;
};
export type OnTie = 'ask' | 'superOver' | 'tie';
export type RulesField = keyof RulesForm;

const text = (value: number | null) => (value === null ? '' : String(value));

/** A new match or tournament asks the scorer on a tie: grounds settle ties in different ways. */
export function rulesFormFor(presetKey: PresetKey): RulesForm {
  return { ...rulesFormOf(getPreset(presetKey)), onTie: 'ask' };
}

function onTieOf(c: Pick<PlayingConditions, 'superOverOnTie' | 'tieDecidedBy'>): OnTie {
  if (c.tieDecidedBy === 'scorer') return 'ask';
  return c.superOverOnTie ? 'superOver' : 'tie';
}

const CUSTOM = ' (custom)';

/** The preset these conditions started from (`conditionsFrom` keeps its name). */
export function presetKeyOf(conditions: PlayingConditions): PresetKey {
  const name = conditions.name.endsWith(CUSTOM)
    ? conditions.name.slice(0, -CUSTOM.length)
    : conditions.name;
  const keys = Object.keys(PRESETS) as PresetKey[];
  return keys.find((key) => PRESETS[key].name === name) ?? 't8TennisBall';
}

/** Saved conditions as form values, to change them again. */
export function rulesFormOf(preset: PlayingConditions): RulesForm {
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
    limitOvers: preset.maxOversPerBowler !== null,
    bowlersAllowedMore: preset.bowlersAllowedMore.map((row) => ({
      bowlers: text(row.bowlers),
      maxOvers: text(row.maxOvers),
    })),
    partOverCountsAsOver: preset.partOverCountsAsOver,
    onTie: onTieOf(preset),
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
  maxOversPerBowler: 'Enter up to how many overs a bowler can bowl.',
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
    maxOversPerBowler: form.limitOvers ? whole(form.maxOversPerBowler) : null,
    extras: {
      ...preset.extras,
      wideRuns: whole(form.wideRuns),
      noBallRuns: whole(form.noBallRuns),
      wideRebowled: form.wideRebowled,
      noBallRebowled: form.noBallRebowled,
      freeHitOnNoBall: form.freeHitOnNoBall,
    },
    lastManStanding: form.lastManStanding,
    partOverCountsAsOver: form.partOverCountsAsOver,
    retirement: { ...preset.retirement, retireAtRuns: optionalWhole(form.retireAtRuns) },
    bowlersAllowedMore: (form.limitOvers ? form.bowlersAllowedMore : []).map((row) => ({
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
  // Settling a tie is about the day, not the format: it doesn't make the format "custom".
  const custom = JSON.stringify(edited) !== JSON.stringify(preset);
  Object.assign(edited, {
    superOverOnTie: form.onTie === 'superOver',
    tieDecidedBy: form.onTie === 'ask' ? 'scorer' : 'rules',
  });

  const parsed = PlayingConditionsSchema.safeParse({
    ...edited,
    name: custom ? `${preset.name}${CUSTOM}` : preset.name,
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

/** Ticks or unticks a player. The team's usual captain leads whenever they are picked. */
export function togglePlayer(
  xi: XiSelection,
  id: string,
  usualCaptainId: string | null,
): XiSelection {
  const adding = !xi.playerIds.includes(id);
  const playerIds = adding
    ? [...xi.playerIds, id]
    : xi.playerIds.filter((playerId) => playerId !== id);
  const still = (playerId: string | null) =>
    playerId !== null && playerIds.includes(playerId) ? playerId : null;
  return {
    playerIds,
    captainId: still(xi.captainId) ?? (adding && id === usualCaptainId ? id : null),
    keeperId: still(xi.keeperId),
  };
}

/**
 * The XI of the team's last match, from the players who can play now (a past player or one in
 * the other XI drops out, and so does their captaincy or keeping). `null` when nobody is left,
 * or when it has more players than this match takes (a different format).
 */
export function xiFromLast(
  last: XiSelection,
  available: readonly string[],
  size: number,
): XiSelection | null {
  const playerIds = last.playerIds.filter((id) => available.includes(id));
  if (playerIds.length === 0 || playerIds.length > size) return null;
  const still = (id: string | null) => (id !== null && playerIds.includes(id) ? id : null);
  return { playerIds, captainId: still(last.captainId), keeperId: still(last.keeperId) };
}

/**
 * Everyone, when the squad has exactly enough players; `null` otherwise, so "Select all" never
 * picks more than the XI. The captain chosen stays, else the team's usual captain leads.
 */
export function selectAll(
  xi: XiSelection,
  available: readonly string[],
  size: number,
  usualCaptainId: string | null,
): XiSelection | null {
  if (available.length !== size) return null;
  const captainId =
    xi.captainId && available.includes(xi.captainId)
      ? xi.captainId
      : usualCaptainId && available.includes(usualCaptainId)
        ? usualCaptainId
        : null;
  const keeperId = xi.keeperId && available.includes(xi.keeperId) ? xi.keeperId : null;
  return { playerIds: [...available], captainId, keeperId };
}

export const NO_XI: XiSelection = { playerIds: [], captainId: null, keeperId: null };

/** The same players, captain and keeper, in any order. */
export function sameXi(a: XiSelection, b: XiSelection): boolean {
  return (
    a.playerIds.length === b.playerIds.length &&
    a.playerIds.every((id) => b.playerIds.includes(id)) &&
    a.captainId === b.captainId &&
    a.keeperId === b.keeperId
  );
}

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
    const base = c.maxOversPerBowler;
    parts.push(
      c.bowlersAllowedMore.length === 0
        ? `up to ${base} ${base === 1 ? 'over' : 'overs'} per bowler`
        : c.bowlersAllowedMore
            .map(
              ({ bowlers, maxOvers }, i) =>
                `${bowlers} ${bowlers === 1 ? 'bowler' : 'bowlers'} up to ${maxOvers}` +
                (i === 0 ? ' overs' : ''),
            )
            .concat(`others ${base}`)
            .join(', '),
    );
  }
  if (c.lastManStanding) parts.push('last man stands');
  if (c.retirement.retireAtRuns !== null) parts.push(`retire at ${c.retirement.retireAtRuns}`);
  return parts.join(' · ');
}

/**
 * How the overs split between bowlers at the limits, in plain words, and the fewest bowlers a
 * side needs to bowl them all: "8 overs = 2 bowlers × 2 + 4 bowlers × 1." Longest spells first.
 */
export function bowlingPlan(c: PlayingConditions): { text: string; bowlersNeeded: number } | null {
  if (c.oversPerInnings === null || c.maxOversPerBowler === null) return null;
  const spells: number[] = [];
  let remaining = c.oversPerInnings;
  const longSpells = c.bowlersAllowedMore
    .flatMap(({ bowlers, maxOvers }) => Array<number>(bowlers).fill(maxOvers))
    .sort((a, b) => b - a);
  for (const spell of [...longSpells, ...Array<number>(remaining).fill(c.maxOversPerBowler)]) {
    if (remaining <= 0) break;
    const overs = Math.min(spell, remaining);
    spells.push(overs);
    remaining -= overs;
  }

  const groups: { bowlers: number; overs: number }[] = [];
  for (const overs of spells) {
    const last = groups.at(-1);
    if (last?.overs === overs) last.bowlers += 1;
    else groups.push({ bowlers: 1, overs });
  }
  const text = groups
    .map(({ bowlers, overs }) => `${bowlers} ${bowlers === 1 ? 'bowler' : 'bowlers'} × ${overs}`)
    .join(' + ');
  // Nobody bowls two overs in a row, so more than one over always needs two bowlers.
  const bowlersNeeded = Math.max(spells.length, c.oversPerInnings > 1 ? 2 : 1);
  return { text: `${c.oversPerInnings} overs = ${text}.`, bowlersNeeded };
}
