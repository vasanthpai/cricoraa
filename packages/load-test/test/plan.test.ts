import { describe, expect, it } from 'vitest';
import { replay } from '@cricoraa/engine';
import { parseMatchEvent, parsePlayingConditions, type MatchEventInput } from '@cricoraa/schema';
import {
  GOLDEN_MATCH,
  SIZES,
  byStage,
  parseArgs,
  scorersFor,
  sidesOf,
  summary,
  withIds,
} from '../src/plan';

const golden = GOLDEN_MATCH as unknown as {
  conditions: unknown;
  events: MatchEventInput[];
  expected: { innings: { runs: number; wickets: number }[] };
};

describe('the match each fake scorer replays', () => {
  it('names at most 11 players a side, so they fit one XI each', () => {
    const sides = sidesOf(golden.events);
    expect(sides.home.length).toBeGreaterThan(0);
    expect(sides.home.length).toBeLessThanOrEqual(11);
    expect(sides.away.length).toBeLessThanOrEqual(11);
    expect(sides.home.filter((name) => sides.away.includes(name))).toEqual([]);
  });

  it('still replays to the real totals once the names are player IDs', () => {
    const sides = sidesOf(golden.events);
    const ids = Object.fromEntries(
      [...sides.home, ...sides.away].map((name, i) => [name, `id-${i}`]),
    );
    const events = withIds(golden.events, ids);
    expect(JSON.stringify(events)).not.toContain(sides.home[0]!);
    const r = replay(parsePlayingConditions(golden.conditions), events.map(parseMatchEvent));
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.innings.map((inn) => [inn.runs, inn.wickets])).toEqual(
      golden.expected.innings.map((inn) => [inn.runs, inn.wickets]),
    );
  });

  it('refuses a name it has no ID for, rather than sending a wrong ball', () => {
    expect(() => withIds([{ type: 'batterIn', playerId: 'Nobody' }], {})).toThrow(/Nobody/);
  });
});

describe('sizes and arguments', () => {
  it('has a small check run and a full run', () => {
    expect(parseArgs(['small'])).toEqual(SIZES.small);
    expect(parseArgs(['full'])).toEqual(SIZES.full);
    expect(parseArgs(['small', '--matches', '3', '--minutes', '2'])).toEqual({
      ...SIZES.small,
      matches: 3,
      minutes: 2,
    });
    expect(() => parseArgs(['huge'])).toThrow(/small or full/);
    expect(() => parseArgs(['full', '--matches', '0'])).toThrow(/matches/);
    expect(() => parseArgs(['full', '--matches', '500'])).toThrow(/matches/);
  });

  it('shares matches between a few scorer accounts, at most 10 each', () => {
    expect(scorersFor(5)).toBe(1);
    expect(scorersFor(10)).toBe(1);
    expect(scorersFor(11)).toBe(2);
    expect(scorersFor(50)).toBe(5);
  });
});

describe('by stage of the match', () => {
  it('splits save times by how far into the match the ball was, to see the replay grow', () => {
    const stages = byStage([
      { seq: 0, ms: 100 },
      { seq: 49, ms: 200 },
      { seq: 50, ms: 300 },
      { seq: 200, ms: 900 },
    ]);
    expect(stages.map((s) => [s.label, s.summary.count, s.summary.max])).toEqual([
      ['balls 1–50', 2, 200],
      ['balls 51–150', 1, 300],
      ['ball 151 on', 1, 900],
    ]);
    expect(byStage([{ seq: 3, ms: 10 }]).map((s) => s.label)).toEqual(['balls 1–50']);
  });
});

describe('summary', () => {
  it('gives the middle, the 95th percentile and the slowest', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(summary(values)).toEqual({ count: 100, p50: 50, p95: 95, max: 100 });
    expect(summary([])).toEqual({ count: 0, p50: null, p95: null, max: null });
  });
});
