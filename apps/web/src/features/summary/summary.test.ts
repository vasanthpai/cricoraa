import { describe, expect, it } from 'vitest';
import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
} from '@cricoraa/schema';
import type { MatchResult } from '@cricoraa/engine';
import {
  scorecard,
  type BattingLine,
  type BowlingLine,
  type InningsCard,
} from '../scoring/scorecard';
import type { Roster } from '../scoring/session';
import { matchSummary } from './summary';

const roster: Roster = {
  home: { name: 'Lions', players: [] },
  away: { name: 'Tigers', players: [] },
};

const bat = (name: string, runs: number, balls: number, notOut = false): BattingLine => ({
  playerId: name,
  name,
  howOut: notOut ? 'not out' : 'b X',
  howOutParts: [],
  runs,
  balls,
  fours: 0,
  sixes: 0,
  strikeRate: '0',
  notOut,
});
const bowl = (name: string, wickets: number, runs: number, overs = '2'): BowlingLine => ({
  playerId: name,
  name,
  overs,
  maidens: 0,
  runs,
  wickets,
  economy: '0',
  wides: 0,
  noBalls: 0,
});
const innings = (
  battingSide: 'home' | 'away',
  runs: number,
  wickets: number,
  overs: string,
  batting: BattingLine[],
  bowling: BowlingLine[],
  superOver: number | null = null,
): InningsCard => ({
  battingSide,
  superOver,
  title: '',
  runs,
  wickets,
  overs,
  runRate: '0.00',
  closed: true,
  batting,
  didNotBat: [],
  extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0 } as InningsCard['extras'],
  extrasTotal: 0,
  fallOfWickets: [],
  bowling,
  overList: [],
});

const lionsInnings = innings(
  'home',
  85,
  3,
  '10',
  [
    bat('Lalit', 40, 25),
    bat('Lokesh', 22, 15),
    bat('Liyakat', 22, 10, true),
    bat('Lakshya', 0, 0, true),
  ],
  [bowl('Tarun', 1, 20), bowl('Tejas', 2, 18), bowl('Tanmay', 0, 30), bowl('Tilak', 2, 17)],
);
const tigersInnings = innings(
  'away',
  60,
  5,
  '10',
  [bat('Tarun', 30, 20), bat('Tejas', 15, 12)],
  [bowl('Lalit', 3, 12), bowl('Lokesh', 2, 25)],
);
const won: MatchResult = {
  kind: 'win',
  winner: 'home',
  margin: { type: 'runs', runs: 25 },
} as MatchResult;

const base = { roster, ground: 'Shivaji Park', date: '9 Dec 2026' };

describe('matchSummary', () => {
  it('gives each side its score, top batters and its own bowlers', () => {
    const s = matchSummary({ ...base, cards: [lionsInnings, tigersInnings], result: won });
    expect(s.heading).toBe('Lions v Tigers');
    expect(s.status).toBe('Lions won by 25 runs');
    expect(s.finished).toBe(true);
    expect(s.details).toBe('Shivaji Park · 9 Dec 2026');
    const [lions, tigers] = s.sides;
    expect(lions).toMatchObject({ team: 'Lions', score: '85/3', overs: '10' });
    // Most runs first; level on runs, the quicker innings first.
    expect(lions!.batters.map((b) => b.text)).toEqual(['Lalit 40 (25)', 'Liyakat 22* (10)']);
    // Lions bowled in the Tigers' innings.
    expect(lions!.bowlers.map((b) => b.text)).toEqual(['Lalit 3/12 (2)', 'Lokesh 2/25 (2)']);
    // Most wickets first; level on wickets, fewer runs first.
    expect(tigers!.bowlers.map((b) => b.text)).toEqual(['Tilak 2/17 (2)', 'Tejas 2/18 (2)']);
  });

  it('shows a side that has not batted yet, and marks a match still in progress', () => {
    const s = matchSummary({ ...base, cards: [lionsInnings], result: null });
    expect(s.status).toBe('In progress');
    expect(s.finished).toBe(false);
    expect(s.sides[1]).toMatchObject({ team: 'Tigers', score: 'Yet to bat', batters: [] });
    expect(s.sides[1]!.bowlers).toHaveLength(2);
  });

  it('leaves out batters who never faced a ball', () => {
    const s = matchSummary({
      ...base,
      cards: [
        innings('home', 0, 0, '0', [bat('Lalit', 0, 0, true), bat('Lokesh', 0, 0, true)], []),
      ],
      result: null,
    });
    expect(s.sides[0]!.batters).toEqual([]);
  });

  it('keeps the main innings on the sides and adds the super over as a line', () => {
    const s = matchSummary({
      ...base,
      cards: [
        lionsInnings,
        { ...tigersInnings, runs: 85, wickets: 7 },
        innings('away', 11, 1, '1', [bat('Tarun', 11, 6, true)], [bowl('Lalit', 1, 11, '1')], 1),
        innings('home', 8, 2, '1', [bat('Lalit', 8, 6)], [bowl('Tarun', 2, 8, '1')], 1),
      ],
      result: { kind: 'win', winner: 'away', margin: { type: 'superOver' } } as MatchResult,
    });
    expect(s.sides.map((side) => side.score)).toEqual(['85/3', '85/7']);
    expect(s.superOver).toBe('Super over: Tigers 11/1, Lions 8/2');
    expect(s.status).toBe('Tigers won the super over');
    expect(s.sides[1]!.batters[0]!.text).toBe('Tarun 30 (20)');
  });

  it('names the player of the match once the scorer has', () => {
    const named: Roster = {
      ...roster,
      away: { name: 'Tigers', players: [{ id: 'a1', name: 'Tarun' }] },
    };
    const args = { ...base, roster: named, cards: [lionsInnings, tigersInnings], result: null };
    expect(matchSummary(args).playerOfMatch).toBeNull();
    expect(matchSummary({ ...args, playerOfMatchId: 'a1' }).playerOfMatch).toBe(
      'Player of the match: Tarun (Tigers)',
    );
  });

  it('says tied and no result, and leaves out a missing ground', () => {
    expect(
      matchSummary({
        ...base,
        cards: [lionsInnings, tigersInnings],
        result: { kind: 'tie' } as MatchResult,
      }).status,
    ).toBe('Match tied');
    const noResult = matchSummary({
      ...base,
      ground: null,
      cards: [lionsInnings],
      result: { kind: 'noResult' } as MatchResult,
    });
    expect(noResult.status).toBe('No result');
    expect(noResult.details).toBe('9 Dec 2026');
  });

  it('uses the same numbers as the scorecard of a scored match', () => {
    const conditions = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 3 });
    const squad: Roster = {
      home: {
        name: 'Lions',
        players: [
          { id: 'h1', name: 'Lalit' },
          { id: 'h2', name: 'Lokesh' },
          { id: 'h3', name: 'Liyakat' },
        ],
      },
      away: {
        name: 'Tigers',
        players: [
          { id: 'a1', name: 'Tarun' },
          { id: 'a2', name: 'Tejas' },
          { id: 'a3', name: 'Tanmay' },
        ],
      },
    };
    const inputs: MatchEventInput[] = [
      {
        type: 'inningsStart',
        battingSide: 'home',
        strikerId: 'h1',
        nonStrikerId: 'h2',
        bowlerId: 'a1',
      },
      { type: 'ball', batRuns: 4, boundary: true },
      { type: 'ball', batRuns: 1 },
      { type: 'ball', batRuns: 0, wicket: { kind: 'bowled', playerOutId: 'h2' } },
    ] as MatchEventInput[];
    const events = inputs.map(parseMatchEvent);
    const state = replay(conditions, events);
    expect(state.ok).toBe(true);
    const cards = scorecard(conditions, events, squad);
    const s = matchSummary({ ...base, roster: squad, cards, result: null });
    expect(s.sides[0]).toMatchObject({
      score: `${cards[0]!.runs}/${cards[0]!.wickets}`,
      overs: cards[0]!.overs,
    });
    expect(s.sides[0]!.batters.map((b) => b.text)).toEqual(['Lalit 5* (2)', 'Lokesh 0 (1)']);
    expect(s.sides[1]!.bowlers.map((b) => b.text)).toEqual(['Tarun 1/5 (0.3)']);
  });
});
