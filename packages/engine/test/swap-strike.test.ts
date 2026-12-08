import { describe, expect, it } from 'vitest';
import { conditions, dot, play, repeat, run, runs, start } from './helpers';
import type { MatchEventInput } from '@cricoraa/schema';

/** The umpire says the other batter is facing: swap the ends without a delivery. */
const swap: MatchEventInput = { type: 'swapStrike' };
const t5 = conditions('t5');

describe('swap strike', () => {
  it('swaps striker and non-striker between balls', () => {
    const s = play(t5, [start(), swap]);
    expect(s.innings[0]).toMatchObject({ strikerId: 'h2', nonStrikerId: 'h1', legalBalls: 0 });
  });

  it('works mid-over and the next ball is credited to the new striker', () => {
    const s = play(t5, [start(), dot(), swap, runs(4, true)]);
    const inn = s.innings[0]!;
    expect(inn.batters.h2!.runs).toBe(4);
    expect(inn.batters.h1!.runs).toBe(0);
    expect(inn.legalBalls).toBe(2);
  });

  it('undo swaps them back', () => {
    const s = play(t5, [start(), swap, { type: 'undo' }]);
    expect(s.innings[0]).toMatchObject({ strikerId: 'h1', nonStrikerId: 'h2' });
  });

  it('is checked by the recorded names on the next ball', () => {
    const r = run(t5, [
      start(),
      swap,
      { type: 'ball', batRuns: 1, strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('strikerMismatch');
  });

  it('needs two batters at the crease (last man standing bats alone)', () => {
    const r = run(conditions('box6'), [start('home', 'h1', null), swap]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('noNonStriker');
  });

  it('is refused between innings', () => {
    const over = (bowler: string): MatchEventInput[] => [
      { type: 'bowlerChange', playerId: bowler },
      ...repeat(6, dot),
    ];
    const innings = [
      start(),
      ...repeat(6, dot),
      ...over('a2'),
      ...over('a3'),
      ...over('a4'),
      ...over('a5'),
    ];
    const r = run(t5, [...innings, swap]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('noOpenInnings');
  });
});
