import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type ScoringEventInput,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import { commentary } from '../commentary/commentary';
import { scorecard } from '../scoring/scorecard';
import { ballLog, type Roster } from '../scoring/session';
import { feedRows, lastWicket, screenLink, screenOptions } from './screen';

const squad = (prefix: string, names: string[]) =>
  names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));
const roster: Roster = {
  home: { name: 'Lions', players: squad('h', ['Lalit', 'Lokesh', 'Liyakat', 'Lakshman']) },
  away: { name: 'Tigers', players: squad('a', ['Tarun', 'Tejas', 'Tanmay', 'Tilak']) },
};
const t5 = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 4 });
const ball = (batRuns = 0, extra: Partial<ScoringEventInput> = {}): ScoringEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as ScoringEventInput;
const open: ScoringEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const parse = (inputs: MatchEventInput[]) => inputs.map(parseMatchEvent);

describe('the big-screen link', () => {
  it('reads the layout and big moments, with safe defaults', () => {
    expect(screenOptions('')).toEqual({ layout: 'board', moments: true });
    expect(screenOptions('?layout=feed&moments=off')).toEqual({ layout: 'feed', moments: false });
    expect(screenOptions('?layout=other&moments=maybe')).toEqual({
      layout: 'board',
      moments: true,
    });
  });

  it('leaves the defaults out of the link', () => {
    expect(screenLink('https://app.example', 'm1', { layout: 'board', moments: true })).toBe(
      'https://app.example/screen/m1',
    );
    expect(screenLink('https://app.example', 'm1', { layout: 'feed', moments: false })).toBe(
      'https://app.example/screen/m1?layout=feed&moments=off',
    );
  });
});

describe('the ball-by-ball feed', () => {
  it('pairs each delivery’s words with its ball, newest first', () => {
    const events = parse([open, ball(4, { boundary: true }), ball(1), ball(0, { extra: 'wide' })]);
    const rows = feedRows(commentary(t5, events, roster), ballLog(t5, events), 2);
    expect(rows.map((r) => [r.over, r.label])).toEqual([
      ['0.3', 'wd'],
      ['0.2', '1'],
    ]);
    expect(rows[1]!.text).toContain('Lalit');
  });
});

describe('the last wicket', () => {
  it('names the batter, their innings, how out and the score at the fall', () => {
    const out = ball(0, { wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' } });
    const events = parse([open, ball(4, { boundary: true }), ball(1), ball(1), out]);
    expect(lastWicket(scorecard(t5, events, roster))).toEqual({
      name: 'Lalit',
      score: '5 (3)',
      howOut: 'c Tejas b Tarun',
      fall: '6/1',
    });
    expect(lastWicket(scorecard(t5, parse([open, ball(1)]), roster))).toBeNull();
  });
});
