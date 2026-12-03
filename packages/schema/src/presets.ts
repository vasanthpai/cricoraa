import { parsePlayingConditions, type PlayingConditions } from './playing-conditions';

/**
 * System presets seeded into the catalogue. Organizers pick one and override single rules.
 * Add new presets here AND in supabase/seed.sql until the admin panel exists (v0.2).
 */
const raw = {
  t5: {
    schemaVersion: 1,
    name: 'T5',
    oversPerInnings: 5,
    playersPerSide: 11,
    maxOversPerBowler: 1,
    extras: {},
    retirement: {},
  },
  t6: {
    schemaVersion: 1,
    name: 'T6 (6-a-side)',
    oversPerInnings: 6,
    playersPerSide: 6,
    maxOversPerBowler: 2,
    extras: {},
    retirement: {},
  },
  t8TennisBall: {
    schemaVersion: 1,
    name: 'T8 tennis-ball',
    oversPerInnings: 8,
    playersPerSide: 8,
    maxOversPerBowler: 2,
    extras: { wideRuns: 1, wideRebowled: true, freeHitOnNoBall: true },
    retirement: { retireAtRuns: 30 },
  },
  t10: {
    schemaVersion: 1,
    name: 'T10',
    oversPerInnings: 10,
    playersPerSide: 11,
    maxOversPerBowler: 2,
    extras: {},
    retirement: {},
    powerplays: [{ fromOver: 1, toOver: 3 }],
  },
  t20: {
    schemaVersion: 1,
    name: 'T20',
    oversPerInnings: 20,
    playersPerSide: 11,
    maxOversPerBowler: 4,
    extras: {},
    retirement: {},
    powerplays: [{ fromOver: 1, toOver: 6 }],
    superOverOnTie: true,
  },
  odi50: {
    schemaVersion: 1,
    name: '50 overs',
    oversPerInnings: 50,
    playersPerSide: 11,
    maxOversPerBowler: 10,
    extras: {},
    retirement: {},
    powerplays: [
      { fromOver: 1, toOver: 10 },
      { fromOver: 11, toOver: 40 },
      { fromOver: 41, toOver: 50 },
    ],
  },
  box6: {
    schemaVersion: 1,
    name: 'Box cricket 6-a-side',
    oversPerInnings: 6,
    playersPerSide: 6,
    maxOversPerBowler: 1,
    extras: { wideRuns: 1, noBallRuns: 1 },
    lastManStanding: true,
    retirement: { retireAtRuns: 25 },
  },
} as const;

export type PresetKey = keyof typeof raw;

export const PRESETS: Record<PresetKey, PlayingConditions> = Object.fromEntries(
  Object.entries(raw).map(([key, value]) => [key, parsePlayingConditions(value)]),
) as Record<PresetKey, PlayingConditions>;

export function getPreset(key: PresetKey): PlayingConditions {
  return structuredClone(PRESETS[key]);
}
