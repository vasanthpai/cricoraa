import type { MatchEventInput, TeamSide } from '@cricoraa/schema';
import golden from '../../engine/test/golden/cricsheet-1298150-pakistan-v-india.json';

/**
 * The match every fake scorer replays: a full T20 (Pakistan v India, Cricsheet 1298150, ODC-By)
 * with 11 named players a side, so each side fits one XI.
 */
export const GOLDEN_MATCH = golden;

export type Size = {
  /** Matches scored at the same time. */
  matches: number;
  /** People watching the live pages, spread over the matches. */
  viewers: number;
  /** How long the scorers keep scoring. */
  minutes: number;
  /** Seconds between balls in one match. A real scorer takes about 15. */
  paceSeconds: number;
};

/**
 * small: checks the test itself works, cheap enough to run any time.
 * full: 50 matches at about four times a real scorer's pace, like 200 matches at once, with
 * 200 viewers. Meant for the paid plan; the free plan allows about 200 live connections.
 */
export const SIZES = {
  small: { matches: 5, viewers: 10, minutes: 5, paceSeconds: 5 },
  full: { matches: 50, viewers: 200, minutes: 20, paceSeconds: 4 },
} as const satisfies Record<string, Size>;

const LIMITS: Record<keyof Size, [number, number]> = {
  matches: [1, 100],
  viewers: [0, 500],
  minutes: [1, 60],
  paceSeconds: [1, 60],
};

const FLAGS: Record<string, keyof Size> = {
  '--matches': 'matches',
  '--viewers': 'viewers',
  '--minutes': 'minutes',
  '--pace': 'paceSeconds',
};

/** `small` or `full`, then optional `--matches 3 --viewers 0 --minutes 2 --pace 10`. */
export function parseArgs(argv: string[]): Size {
  const [name, ...rest] = argv;
  if (name !== 'small' && name !== 'full') throw new Error('Give the size: small or full.');
  const size: Size = { ...SIZES[name] };
  for (let i = 0; i < rest.length; i += 2) {
    const key = FLAGS[rest[i]!];
    if (!key) throw new Error(`Unknown option ${rest[i]}.`);
    const value = Number(rest[i + 1]);
    const [min, max] = LIMITS[key];
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`${key}: a whole number from ${min} to ${max}.`);
    }
    size[key] = value;
  }
  return size;
}

/**
 * Supabase allows about 30 sign-ins from one machine in five minutes, so a few accounts score
 * all the matches. The server does the same work for each ball either way.
 */
export const MATCHES_PER_SCORER = 10;
export const scorersFor = (matches: number) => Math.ceil(matches / MATCHES_PER_SCORER);

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/** The names each side uses in the events, in the order they first appear. */
export function sidesOf(events: MatchEventInput[]): Record<TeamSide, string[]> {
  const sides: Record<TeamSide, Set<string>> = { home: new Set(), away: new Set() };
  let batting: TeamSide = 'home';
  const add = (side: TeamSide, name: string | null | undefined) => {
    if (name) sides[side].add(name);
  };
  for (const e of events) {
    if (e.type === 'inningsStart') {
      batting = e.battingSide;
      add(batting, e.strikerId);
      add(batting, e.nonStrikerId);
      add(other(batting), e.bowlerId);
    } else if (e.type === 'batterIn') {
      add(batting, e.playerId);
    } else if (e.type === 'bowlerChange') {
      add(other(batting), e.playerId);
    } else if (e.type === 'ball' && e.wicket) {
      add(batting, e.wicket.playerOutId);
      add(other(batting), e.wicket.fielderId);
    }
  }
  return { home: [...sides.home], away: [...sides.away] };
}

/** The events with every player name (any field ending in `Id`) swapped for a real player ID. */
export function withIds(events: MatchEventInput[], ids: Record<string, string>): MatchEventInput[] {
  const swap = (value: unknown, key: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => swap(item, key));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, k)]));
    }
    if (typeof value === 'string' && key.endsWith('Id')) {
      const id = ids[value];
      if (!id) throw new Error(`No player ID for ${value}.`);
      return id;
    }
    return value;
  };
  return events.map((e) => swap(e, '') as MatchEventInput);
}

export type Summary = { count: number; p50: number | null; p95: number | null; max: number | null };

/** Middle, 95th percentile (nearest rank) and slowest of some timings. */
export function summary(values: number[]): Summary {
  if (values.length === 0) return { count: 0, p50: null, p95: null, max: null };
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p: number) => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
  return { count: sorted.length, p50: rank(0.5), p95: rank(0.95), max: sorted.at(-1)! };
}

export type Timing = { seq: number; ms: number };

const STAGES = [
  { label: 'balls 1–50', from: 0, to: 50 },
  { label: 'balls 51–150', from: 50, to: 150 },
  { label: 'ball 151 on', from: 150, to: Infinity },
];

/**
 * Save times by how far into the match the ball was. The server replays the whole match for
 * every ball, so late balls cost more; this shows by how much. Stages with no balls are left out.
 */
export function byStage(timings: Timing[]): { label: string; summary: Summary }[] {
  return STAGES.map(({ label, from, to }) => ({
    label,
    summary: summary(timings.filter((t) => t.seq >= from && t.seq < to).map((t) => t.ms)),
  })).filter((stage) => stage.summary.count > 0);
}

/** When a run counts as passed: what a scorer and a viewer would still call fine. */
export const PASS = {
  /** Share of balls the server didn't save on the first try. */
  maxFailedShare: 0.01,
  /** Milliseconds for a ball to be saved, 95 times in 100. */
  maxSaveP95: 2000,
  /** Milliseconds for a saved ball to reach a viewer, 95 times in 100. */
  maxViewerP95: 5000,
};
