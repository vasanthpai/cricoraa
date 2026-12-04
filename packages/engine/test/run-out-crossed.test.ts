import { describe, expect, it } from 'vitest';
import type { MatchEventInput } from '@cricoraa/schema';
import { batterIn, conditions, dot, play, repeat, run, runs, start } from './helpers';

/**
 * Law 38.2: on a run out the batter out is the one nearer the broken wicket, and the incoming
 * batter takes that end. `crossed` says the batters had crossed on the unfinished run.
 */
const t5 = conditions('t5');

const runOut = (
  playerOutId: string,
  crossed?: boolean,
  batRuns = 0,
  kind: 'runOut' | 'obstructingTheField' = 'runOut',
): MatchEventInput => ({
  type: 'ball',
  batRuns,
  wicket: { kind, playerOutId, ...(crossed === undefined ? {} : { crossed }) },
});

const ends = (events: MatchEventInput[], c = t5) => {
  const inn = play(c, events).innings[0]!;
  return { striker: inn.strikerId, nonStriker: inn.nonStrikerId };
};

describe('run out after the batters crossed', () => {
  it('non-striker out having crossed: the new batter faces', () => {
    expect(ends([start(), runOut('h2', true), batterIn('h3')])).toEqual({
      striker: 'h3',
      nonStriker: 'h1',
    });
  });

  it('striker out having crossed: the new batter goes to the non-striker end', () => {
    expect(ends([start(), runOut('h1', true), batterIn('h3')])).toEqual({
      striker: 'h2',
      nonStriker: 'h3',
    });
  });

  it('not crossed (or missing): the new batter takes the dismissed batter’s end', () => {
    expect(ends([start(), runOut('h1', false), batterIn('h3')])).toEqual({
      striker: 'h3',
      nonStriker: 'h2',
    });
    expect(ends([start(), runOut('h1'), batterIn('h3')])).toEqual({
      striker: 'h3',
      nonStriker: 'h2',
    });
  });

  it('applies the crossing after the completed runs', () => {
    // One run completed (ends change), crossed again on the second, striker h1 out.
    // After the run h1 is at the non-striker end; crossing puts h1 back at the striker end.
    expect(ends([start(), runOut('h1', true, 1), batterIn('h3')])).toEqual({
      striker: 'h3',
      nonStriker: 'h2',
    });
  });

  it('still changes ends at the end of the over', () => {
    const events = [start(), ...repeat(5, dot), runOut('h2', true), batterIn('h3')];
    // Before the over-end swap the new batter would face; after it they are at the far end.
    expect(ends(events)).toEqual({ striker: 'h1', nonStriker: 'h3' });
  });

  it('works for obstructing the field', () => {
    expect(ends([start(), runOut('h2', true, 0, 'obstructingTheField'), batterIn('h3')])).toEqual({
      striker: 'h3',
      nonStriker: 'h1',
    });
  });

  it('is rejected on any other dismissal', () => {
    const r = run(t5, [
      start(),
      { type: 'ball', wicket: { kind: 'bowled', playerOutId: 'h1', crossed: true } },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('invalidBall');
  });

  it('is reversed by undo', () => {
    expect(ends([start(), runOut('h2', true), { type: 'undo' }])).toEqual({
      striker: 'h1',
      nonStriker: 'h2',
    });
  });
});

describe('local rule: the new batter always faces the next ball', () => {
  const local = conditions('t5', { newBatterFacesNextBall: true });

  it('puts the incoming batter on strike after a run out at the non-striker end', () => {
    expect(ends([start(), runOut('h2', false), batterIn('h3')], local)).toEqual({
      striker: 'h3',
      nonStriker: 'h1',
    });
  });

  it('puts the incoming batter on strike even after a crossed run out of the striker', () => {
    expect(ends([start(), runOut('h1', true), batterIn('h3')], local)).toEqual({
      striker: 'h3',
      nonStriker: 'h2',
    });
  });

  it('applies at the start of a new over too', () => {
    // Striker out on the last ball: by Law the new batter starts the next over at the far end.
    const events = [start(), ...repeat(5, dot), runOut('h1', false), batterIn('h3')];
    expect(ends(events)).toEqual({ striker: 'h2', nonStriker: 'h3' });
    expect(ends(events, local)).toEqual({ striker: 'h3', nonStriker: 'h2' });
  });

  it('is off by default (Laws of Cricket)', () => {
    expect(t5.newBatterFacesNextBall).toBe(false);
    // After a single h2 faces; h1 is run out at the non-striker end; h3 joins h2 there.
    expect(ends([start(), runs(1), runOut('h1', false), batterIn('h3')])).toEqual({
      striker: 'h2',
      nonStriker: 'h3',
    });
  });
});
