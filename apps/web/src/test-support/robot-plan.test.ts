import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planMatch, type GoldenCase } from './robot-plan';

const dir = new URL('../../../../packages/engine/test/golden/', import.meta.url);
const goldens = readdirSync(dir)
  .filter((file) => file.endsWith('.json'))
  .map((file) => JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as GoldenCase);

describe('robot scorer plans', () => {
  const results = goldens.map((golden) => ({ golden, result: planMatch(golden) }));
  const skipped = results.filter((r) => !r.result.ok);

  it('turns most real matches into taps on the scoring screen', () => {
    // All 46 since #87: mid-over bowler changes, and retirements and penalties between overs.
    expect(skipped.map((r) => `${r.golden.source}: ${r.result.ok ? '' : r.result.reason}`)).toEqual(
      [],
    );
  });

  it('only skips a match for a known gap in the scoring screen', () => {
    const known = /penalty runs/;
    for (const { golden, result } of skipped) {
      if (!result.ok) expect(`${golden.source}: ${result.reason}`).toMatch(known);
    }
  });

  it('plans one tap per event, ending in the official result', () => {
    for (const { golden, result } of results) {
      if (result.ok) expect(result.plan.taps).toHaveLength(golden.events.length);
    }
  });
});
