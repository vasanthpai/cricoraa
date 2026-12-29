import { describe, expect, it } from 'vitest';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
} from '@cricoraa/schema';
import type { Roster } from '../scoring/session';
import {
  manhattanSummary,
  matchCharts,
  neededRates,
  ordinal,
  phasesOf,
  rate,
  rateSummary,
  standsSummary,
  wormSummary,
} from './charts';

// Two overs a side, 4 players a side, no bowling limit.
const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  oversPerInnings: 2,
  playersPerSide: 4,
  maxOversPerBowler: null,
  powerplays: [],
});
const roster: Roster = {
  home: {
    name: 'Lions',
    players: [
      { id: 'h1', name: 'Lalit' },
      { id: 'h2', name: 'Lokesh' },
      { id: 'h3', name: 'Lakshman' },
      { id: 'h4', name: 'Lucky' },
    ],
  },
  away: {
    name: 'Tigers',
    players: [
      { id: 'a1', name: 'Tarun' },
      { id: 'a2', name: 'Tejas' },
      { id: 'a3', name: 'Tilak' },
      { id: 'a4', name: 'Tushar' },
    ],
  },
};
const ball = (e: Record<string, unknown> = {}): MatchEventInput =>
  ({ type: 'ball', ...e }) as MatchEventInput;
const four = ball({ batRuns: 4, boundary: true });

/*
 * Lions: over 1 (Tarun) 4, wide, 1, out (Lokesh bowled), Lakshman in, 0, 2, 0 = 8/1.
 *        over 2 (Tejas) six dots = 8/1 after 2 overs.
 * Tigers chase 9: over 1 (Lalit) 4, 4, 1 = 9/0 off 3 balls.
 */
const events = [
  {
    type: 'inningsStart',
    battingSide: 'home',
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
  },
  four,
  ball({ extra: 'wide' }),
  ball({ batRuns: 1 }),
  ball({ wicket: { kind: 'bowled', playerOutId: 'h2' } }),
  { type: 'batterIn', playerId: 'h3' },
  ball(),
  ball({ batRuns: 2 }),
  ball(),
  { type: 'bowlerChange', playerId: 'a2' },
  ball(),
  ball(),
  ball(),
  ball(),
  ball(),
  ball(),
  {
    type: 'inningsStart',
    battingSide: 'away',
    strikerId: 'a1',
    nonStrikerId: 'a2',
    bowlerId: 'h1',
  },
  four,
  four,
  ball({ batRuns: 1 }),
].map((e) => parseMatchEvent(e as MatchEventInput));

describe('match charts', () => {
  const [lions, tigers] = matchCharts(conditions, events, roster);

  it('counts each over, a wide in the over it was bowled in', () => {
    expect(lions!.overList).toEqual([
      { over: 1, runs: 8, wickets: 1, total: 8, totalWickets: 1, legalBalls: 6 },
      { over: 2, runs: 0, wickets: 0, total: 8, totalWickets: 1, legalBalls: 12 },
    ]);
    expect(tigers!.overList).toEqual([
      { over: 1, runs: 9, wickets: 0, total: 9, totalWickets: 0, legalBalls: 3 },
    ]);
    expect(tigers).toMatchObject({ team: 'Tigers', target: 9, overs: '0.3', oversLimit: 2 });
  });

  it('lists the stands: the wicket ball ends one, the last is unbroken', () => {
    expect(lions!.stands).toEqual([
      { wicket: 1, names: ['Lalit', 'Lokesh'], runs: 6, balls: 3, unbroken: false },
      { wicket: 2, names: ['Lakshman', 'Lalit'], runs: 2, balls: 9, unbroken: true },
    ]);
    expect(tigers!.stands).toEqual([
      { wicket: 1, names: ['Tarun', 'Tejas'], runs: 9, balls: 3, unbroken: true },
    ]);
  });

  it('works out the rate needed after each over of the chase', () => {
    const chase = { ...tigers!, overList: [{ ...tigers!.overList[0]!, total: 5, legalBalls: 6 }] };
    expect(neededRates(chase, 6)).toEqual([4]);
    // Won in the over: nothing more needed.
    expect(neededRates(tigers!, 6)).toEqual([null]);
    expect(rate(9, 3, 6)).toBe('18.00');
  });
});

describe('phases', () => {
  const t10 = parsePlayingConditions(getPreset('t10'));
  const odi = parsePlayingConditions(getPreset('odi50'));

  it('one powerplay: powerplay, middle, and the last quarter as the death', () => {
    expect(phasesOf(t10, 10)).toEqual([
      { name: 'Powerplay', fromOver: 1, toOver: 3 },
      { name: 'Middle', fromOver: 4, toOver: 7 },
      { name: 'Death', fromOver: 8, toOver: 10 },
    ]);
  });

  it('several powerplays are the phases', () => {
    expect(phasesOf(odi, 50).map((p) => p.name)).toEqual([
      'Powerplay 1',
      'Powerplay 2',
      'Powerplay 3',
    ]);
  });

  it('no powerplay: the early overs and the death; a rain-shortened innings follows', () => {
    expect(phasesOf(conditions, 5)).toEqual([
      { name: 'Early overs', fromOver: 1, toOver: 3 },
      { name: 'Death', fromOver: 4, toOver: 5 },
    ]);
    // Revised to 3 overs: the powerplay of 1–3 is the whole innings.
    expect(phasesOf(t10, 3)).toEqual([{ name: 'Powerplay', fromOver: 1, toOver: 3 }]);
    expect(phasesOf(t10, null)).toEqual([]);
  });

  it('adds up each phase from the overs', () => {
    const [lions] = matchCharts(conditions, events, roster);
    expect(lions!.phases).toEqual([
      { name: 'Early overs', fromOver: 1, toOver: 1, runs: 8, wickets: 1, legalBalls: 6 },
      { name: 'Death', fromOver: 2, toOver: 2, runs: 0, wickets: 0, legalBalls: 6 },
    ]);
  });
});

describe('chart summaries in words', () => {
  const innings = matchCharts(conditions, events, roster);

  it('says what each chart shows', () => {
    expect(wormSummary(innings)).toBe(
      'Lions 8/1 in 2.0 overs; Tigers 9/0 in 0.3 overs. Tigers were ahead after 1 of 1 overs.',
    );
    expect(manhattanSummary(innings)).toBe(
      'Best over for Lions: the 1st, 8 runs. Best over for Tigers: the 1st, 9 runs.',
    );
    expect(rateSummary(innings, 6)).toBe(
      'Run rate: Lions 4.00, Tigers 18.00 an over. Tigers scored faster than they needed in 1 of 1 overs.',
    );
    expect(standsSummary(innings[0]!)).toBe(
      'Biggest stand for Lions: Lalit and Lokesh, 6 off 3 balls for the 1st wicket.',
    );
  });

  it('counts in English', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '101st',
    ]);
  });
});
