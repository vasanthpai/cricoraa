import { describe, expect, it } from 'vitest';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type ScoringEventInput,
} from '@cricoraa/schema';
import type { Roster } from '../scoring/session';
import { scoringChanges } from './change-history';

const squad = (prefix: string, names: string[]) =>
  names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));
const roster: Roster = {
  home: { name: 'Lions', players: squad('h', ['Lalit', 'Lokesh', 'Liyakat', 'Lakshman']) },
  away: { name: 'Tigers', players: squad('a', ['Tarun', 'Tejas', 'Tanmay', 'Tilak']) },
};
const t5 = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 4 });

const open: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns = 0, extra: Partial<ScoringEventInput> = {}): ScoringEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as ScoringEventInput;
const four = ball(4, { boundary: true });
const six = ball(6, { boundary: true });
const caught = ball(0, { wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' } });

const changes = (inputs: MatchEventInput[]) =>
  scoringChanges(t5, inputs.map(parseMatchEvent), roster).map((c) => c.text);

describe('scoring changes on the match page', () => {
  it('has nothing to say about a match scored without changes', () => {
    expect(changes([open, four, ball(1), ball(2)])).toEqual([]);
  });

  it('says which ball was edited, what it was and what it became', () => {
    expect(
      changes([open, four, ball(1), { type: 'correction', from: 1, events: [six, ball(1)] }]),
    ).toEqual(['Lions innings, ball 0.1: four changed to six']);
  });

  it('says when the balls after it changed too', () => {
    expect(
      changes([open, four, ball(1), { type: 'correction', from: 1, events: [ball(1), ball(2)] }]),
    ).toEqual(['Lions innings, ball 0.1: four changed to 1 run, and the balls after it updated']);
  });

  it('names a ball taken back with undo, a wicket in full', () => {
    expect(changes([open, four, caught, { type: 'undo' }, ball(2)])).toEqual([
      'Lions innings, ball 0.2 taken back: Lalit out, c Tejas b Tarun',
    ]);
  });

  it('says when an edit was undone, and other steps taken back in plain words', () => {
    expect(
      changes([
        open,
        four,
        { type: 'correction', from: 1, events: [six] },
        { type: 'undo' },
        { type: 'bowlerChange', playerId: 'a2' },
        { type: 'undo' },
      ]),
    ).toEqual([
      'Lions innings, ball 0.1: four changed to six',
      'Lions innings, ball 0.1: the change was undone',
      'Lions innings, after ball 0.1 taken back: Tejas to bowl',
    ]);
  });
});
