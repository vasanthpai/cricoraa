import { describe, expect, it } from 'vitest';
import { getPreset, parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import { replay, resolveEvents } from '../src';

/**
 * The wrong name was picked and that player has batted, bowled or fielded: everything scored so
 * far belongs to someone else (ADR 0022). Not a substitution: the right player was playing.
 */
const conditions = { ...getPreset('t5'), playersPerSide: 3 };
const start: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns: number, more: object = {}) =>
  ({
    type: 'ball',
    batRuns,
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
    ...more,
  }) as MatchEventInput;
const caught = ball(0, { wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' } });
const undo: MatchEventInput = { type: 'undo' };
const replace = (playerId: string, byId: string): MatchEventInput => ({
  type: 'replacePlayer',
  playerId,
  byId,
});
const state = (events: MatchEventInput[]) => {
  const r = replay(
    conditions,
    events.map((e) => parseMatchEvent(e)),
  );
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
};
const errorOf = (events: MatchEventInput[]) => {
  const r = replay(
    conditions,
    events.map((e) => parseMatchEvent(e)),
  );
  return r.ok ? null : r.error.code;
};
/** The match as if the right name had been picked from the start. */
const renamed = (events: MatchEventInput[], from: string, to: string) =>
  JSON.parse(JSON.stringify(events).replaceAll(`"${from}"`, `"${to}"`)) as MatchEventInput[];

describe('replacePlayer', () => {
  const log = [start, ball(4, { boundary: true }), caught];

  it.each([
    ['a batter who is out', 'h1', 'h9'],
    ['a batter still in', 'h2', 'h9'],
    ['a bowler', 'a1', 'a9'],
    ['a catcher', 'a2', 'a9'],
  ])('gives %s’s part in the match to the right player', (_who, wrong, right) => {
    const after = state([...log, replace(wrong, right)]);
    expect(after).toEqual(state(renamed(log, wrong, right)));
    expect(JSON.stringify(after)).not.toContain(`"${wrong}"`);
  });

  it('changes no score', () => {
    const [before] = state(log).innings;
    const [after] = state([...log, replace('h1', 'h9')]).innings;
    expect([after!.runs, after!.wickets, after!.legalBalls]).toEqual([
      before!.runs,
      before!.wickets,
      before!.legalBalls,
    ]);
  });

  it('isn’t a step to undo: Undo takes back the ball before it, with the right name', () => {
    const after = state([...log, replace('h1', 'h9'), undo]);
    expect(after).toEqual(state(renamed(log.slice(0, 2), 'h1', 'h9')));
  });

  it('also renames balls an earlier edit replaced, in case undo brings them back', () => {
    const edited: MatchEventInput[] = [
      start,
      ball(4, { boundary: true }),
      { type: 'correction', from: 1, events: [ball(6, { boundary: true })] } as MatchEventInput,
    ];
    const after = state([...edited, replace('h1', 'h9'), undo]);
    expect(after).toEqual(state(renamed(edited.slice(0, 2), 'h1', 'h9')));
  });

  it('scoring goes on with the right player, and it can be put back', () => {
    const played = [start, ball(1), replace('h2', 'h9')];
    const next = ball(2, { strikerId: 'h9', nonStrikerId: 'h1' });
    expect(state([...played, next]).innings[0]!.runs).toBe(3);
    expect(errorOf([...played, ball(2, { strikerId: 'h2', nonStrikerId: 'h1' })])).not.toBeNull();
    expect(state([...played, replace('h9', 'h2')])).toEqual(state([start, ball(1)]));
  });

  it('refuses to merge two players; a player nobody named changes nothing', () => {
    expect(errorOf([...log, replace('h1', 'h2')])).toBe('playerAlreadyNamed');
    expect(errorOf([...log, replace('h1', 'h1')])).toBe('playerAlreadyNamed');
    expect(state([...log, replace('h7', 'h9')])).toEqual(state(log));
  });

  it('leaves the events it is given untouched', () => {
    const events = [...log, replace('h1', 'h9')].map((e) => parseMatchEvent(e));
    const copy = structuredClone(events);
    resolveEvents(events);
    expect(events).toEqual(copy);
  });
});
