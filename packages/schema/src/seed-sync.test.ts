import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRESETS, type PresetKey } from './presets';

/** supabase/seed.sql must carry exactly the same presets as the code catalogue. */
const seed = readFileSync(new URL('../../../supabase/seed.sql', import.meta.url), 'utf8');
const rows = [...seed.matchAll(/\('(\w+)', '[^']*', '(\{[\s\S]*?\})', \d+\)/g)].map(
  ([, key, json]) => [key as PresetKey, JSON.parse(json!)] as const,
);

describe('seed.sql presets', () => {
  it('has at least one preset row', () => {
    expect(rows.length).toBeGreaterThan(0);
  });

  it.each(rows)('%s matches packages/schema presets', (key, conditions) => {
    expect(PRESETS[key], `unknown preset key ${key}`).toBeDefined();
    expect(conditions).toEqual(PRESETS[key]);
  });
});
