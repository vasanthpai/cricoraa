import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePlayingConditions } from '@cricoraa/schema';
import { run } from './helpers';

/**
 * Golden replays: real (or hand-checked) matches with known totals and results.
 * Add cases with the `golden-test` skill. Format: docs/testing.md.
 */
interface GoldenCase {
  source: string;
  description?: string;
  conditions: unknown;
  events: Parameters<typeof run>[1];
  expected: {
    innings: { runs: number; wickets: number; legalBalls: number }[];
    result: unknown;
  };
}

const dir = new URL('./golden/', import.meta.url);
const cases = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map(
    (file) => [file, JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as GoldenCase] as const,
  );

describe('golden matches', () => {
  it('has golden cases', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases)('%s', (_file, g) => {
    const r = run(parsePlayingConditions(g.conditions), g.events);
    if (!r.ok)
      throw new Error(`${r.error.code} at event ${r.error.eventIndex}: ${r.error.message}`);
    const innings = r.value.innings.map(({ runs, wickets, legalBalls }) => ({
      runs,
      wickets,
      legalBalls,
    }));
    expect(innings).toEqual(g.expected.innings);
    expect(r.value.result).toEqual(g.expected.result);
  });
});
