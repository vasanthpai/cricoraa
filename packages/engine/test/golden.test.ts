import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePlayingConditions } from '@cricoraa/schema';
import { diffGolden, type GoldenCase } from './golden/cricsheet';
import { run } from './helpers';

/**
 * Golden replays: real (or hand-checked) matches with known totals and results.
 * Add cases with the `golden-test` skill or `pnpm golden:import`. Format: docs/testing.md.
 * When a case lists batters and bowlers, every figure on the scorecard is checked too.
 */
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
    expect(r.value.innings).toHaveLength(g.expected.innings.length);
    expect(diffGolden(r.value, g.expected)).toBeNull();
  });
});
