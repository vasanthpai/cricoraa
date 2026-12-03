import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import {
  batterIn,
  bowled,
  bowler,
  conditions,
  dot,
  play,
  repeat,
  run,
  runs,
  start,
} from './helpers';

/** A 1-over-a-side, 3-a-side match keeps result tests short and readable. */
const tiny = conditions('t5', { oversPerInnings: 1, playersPerSide: 3, maxOversPerBowler: 1 });

const firstInnings = (events: MatchEventInput[]): MatchEventInput[] => [start('home'), ...events];
const secondInnings = (events: MatchEventInput[]): MatchEventInput[] => [start('away'), ...events];

describe('innings end', () => {
  it('closes when the overs are complete and sets the target', () => {
    const s = play(tiny, [...firstInnings([runs(4, true), ...repeat(5, dot)]), start('away')]);
    expect(s.innings[0]!.closed).toBe('oversComplete');
    expect(s.innings[1]!.target).toBe(5);
  });

  it('closes when all out (players − 1 wickets)', () => {
    const s = play(tiny, firstInnings([bowled('h1'), batterIn('h3'), bowled('h3')]));
    expect(s.innings[0]!.closed).toBe('allOut');
  });

  it('last man standing: the final batter bats alone', () => {
    const c = conditions('t5', {
      oversPerInnings: 1,
      playersPerSide: 3,
      maxOversPerBowler: 1,
      lastManStanding: true,
    });
    const s = play(c, firstInnings([bowled('h1'), batterIn('h3'), bowled('h3'), runs(1)]));
    const inn = s.innings[0]!;
    expect(inn.closed).toBeNull();
    expect(inn.strikerId).toBe('h2'); // keeps the strike after a single
    expect(inn.nonStrikerId).toBeNull();
  });
});

describe('match results', () => {
  it('win by runs', () => {
    const s = play(tiny, [
      ...firstInnings([runs(6, true), ...repeat(5, dot)]),
      ...secondInnings([runs(4, true), ...repeat(5, dot)]),
    ]);
    expect(s.result).toEqual({ kind: 'win', winner: 'home', margin: { type: 'runs', runs: 2 } });
  });

  it('win by wickets with balls remaining', () => {
    const s = play(tiny, [
      ...firstInnings([runs(4, true), ...repeat(5, dot)]),
      ...secondInnings([runs(6, true)]),
    ]);
    expect(s.innings[1]!.closed).toBe('targetReached');
    expect(s.result).toEqual({
      kind: 'win',
      winner: 'away',
      margin: { type: 'wickets', wickets: 2, ballsRemaining: 5 },
    });
  });

  it('tie', () => {
    const s = play(tiny, [
      ...firstInnings([runs(4, true), ...repeat(5, dot)]),
      ...secondInnings([runs(4, true), ...repeat(5, dot)]),
    ]);
    expect(s.result).toEqual({ kind: 'tie' });
  });

  it('abandoned match has no result', () => {
    const s = play(tiny, firstInnings([runs(1), { type: 'inningsEnd', reason: 'abandoned' }]));
    expect(s.result).toEqual({ kind: 'noResult' });
  });

  it('a conceding side loses', () => {
    const s = play(tiny, firstInnings([{ type: 'inningsEnd', reason: 'conceded' }]));
    expect(s.result).toEqual({ kind: 'win', winner: 'away', margin: { type: 'conceded' } });
  });

  it('rejects events after the result', () => {
    const r = run(tiny, [
      ...firstInnings([runs(4, true), ...repeat(5, dot)]),
      ...secondInnings([runs(6, true)]),
      bowler('h2'),
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('matchComplete');
  });
});

describe('undo', () => {
  it('voids the previous event, and repeated undos walk back further', () => {
    const s = play(tiny, [start(), runs(4, true), runs(1), { type: 'undo' }]);
    expect(s.innings[0]!.runs).toBe(4);
    const s2 = play(tiny, [start(), runs(4, true), runs(1), { type: 'undo' }, { type: 'undo' }]);
    expect(s2.innings[0]!.runs).toBe(0);
  });
});
