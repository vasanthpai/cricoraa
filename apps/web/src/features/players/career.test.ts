import { describe, expect, it } from 'vitest';
import type { PlayerStats } from '@cricoraa/engine';
import {
  battingFigures,
  bowlingFigures,
  careerBallsPerOver,
  fieldingFigures,
  formBars,
  formText,
  headlineFigures,
  noFiguresText,
  type Appearance,
} from './career';

const figures = (over: {
  batting?: Partial<PlayerStats['batting']>;
  bowling?: Partial<PlayerStats['bowling']>;
  fielding?: Partial<PlayerStats['fielding']>;
  matches?: number;
}): PlayerStats => ({
  playerId: 'p1',
  teamId: 't1',
  matches: over.matches ?? 1,
  impact: 0,
  batting: {
    innings: 0,
    notOuts: 0,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    highest: null,
    fifties: 0,
    hundreds: 0,
    ducks: 0,
    fastestFifty: null,
    ...over.batting,
  },
  bowling: {
    innings: 0,
    legalBalls: 0,
    runs: 0,
    wickets: 0,
    maidens: 0,
    dotBalls: 0,
    wides: 0,
    noBalls: 0,
    best: null,
    threeWickets: 0,
    fiveWickets: 0,
    hatTricks: 0,
    ...over.bowling,
  },
  fielding: { catches: 0, runOuts: 0, stumpings: 0, keeperCatches: 0, ...over.fielding },
});

describe('formText', () => {
  it('puts a match in a line: runs (balls), wickets/runs (overs), and catches', () => {
    const f = figures({
      batting: { innings: 1, notOuts: 1, runs: 34, balls: 20 },
      bowling: { innings: 1, legalBalls: 18, runs: 18, wickets: 2 },
      fielding: { catches: 2 },
    });
    expect(formText(f, 6)).toBe('34* (20) · 2/18 (3.0) · 2 catches');
  });

  it('shows a duck, leaves out a not-out batter who faced nothing, and counts 5-ball overs', () => {
    expect(formText(figures({ batting: { innings: 1, runs: 0, balls: 1 } }), 6)).toBe('0 (1)');
    const nonStriker = figures({
      batting: { innings: 1, notOuts: 1 },
      bowling: { innings: 1, legalBalls: 7, runs: 9, wickets: 0 },
    });
    expect(formText(nonStriker, 5)).toBe('0/9 (1.2)');
    expect(formText(figures({ fielding: { runOuts: 1 } }), 6)).toBe('1 run out');
    expect(formText(figures({}), 6)).toBe('Fielded');
  });
});

describe('career figures', () => {
  const appearance = (ballsPerOver: number) => ({ ballsPerOver }) as Appearance;

  it('uses the matches’ over length when they agree, else six', () => {
    expect(careerBallsPerOver([appearance(5), appearance(5)])).toBe(5);
    expect(careerBallsPerOver([appearance(5), appearance(6)])).toBe(6);
  });

  it('shows batting with average and strike rate, and dashes before a first dismissal', () => {
    const p = figures({
      matches: 3,
      batting: { innings: 3, notOuts: 3, runs: 45, balls: 30, highest: { runs: 20, notOut: true } },
    });
    expect(battingFigures(p)).toEqual([
      { label: 'Matches', value: '3' },
      { label: 'Innings', value: '3' },
      { label: 'Not out', value: '3' },
      { label: 'Runs', value: '45' },
      { label: 'Highest', value: '20*' },
      { label: 'Average', value: '–' },
      { label: 'Strike rate', value: '150.0' },
      { label: '50s / 100s', value: '0 / 0' },
      { label: '4s / 6s', value: '0 / 0' },
    ]);
  });

  it('shows bowling, and nothing for a player who never bowled or fielded', () => {
    const p = figures({
      bowling: { innings: 2, legalBalls: 24, runs: 30, wickets: 3, best: { wickets: 2, runs: 12 } },
    });
    expect(bowlingFigures(p, 6)).toContainEqual({ label: 'Economy', value: '7.50' });
    expect(bowlingFigures(p, 6)).toContainEqual({ label: 'Overs', value: '4.0' });
    expect(bowlingFigures(p, 6)).toContainEqual({ label: 'Average', value: '10.00' });
    expect(bowlingFigures(figures({}), 6)).toBe(null);
    expect(battingFigures(figures({}))).toBe(null);
    expect(fieldingFigures(figures({}))).toBe(null);
  });
});

describe('noFiguresText', () => {
  it('tells a player never picked from one in the XI who has yet to do anything', () => {
    expect(noFiguresText(0)).toBe('No matches yet.');
    expect(noFiguresText(1)).toBe('In the XI for 1 match, but yet to bat, bowl or take a catch.');
    expect(noFiguresText(3)).toContain('3 matches');
  });
});

describe('headline figures', () => {
  it('gives six cards: matches, runs, average, strike rate, wickets and best', () => {
    const p = figures({
      matches: 14,
      batting: { innings: 13, notOuts: 1, runs: 412, balls: 278 },
      bowling: { innings: 6, legalBalls: 66, runs: 98, wickets: 6, best: { wickets: 3, runs: 18 } },
    });
    expect(headlineFigures(p)).toEqual([
      { label: 'Matches', value: '14' },
      { label: 'Runs', value: '412' },
      { label: 'Average', value: '34.33' },
      { label: 'Strike rate', value: '148.2' },
      { label: 'Wickets', value: '6' },
      { label: 'Best', value: '3/18' },
    ]);
  });

  it('shows a dash for what the player hasn’t done yet', () => {
    const p = figures({ bowling: { innings: 1, legalBalls: 6, runs: 9, wickets: 0 } });
    expect(headlineFigures(p).map((f) => f.value)).toEqual(['1', '–', '–', '–', '0', '–']);
  });
});

describe('form bars', () => {
  const match = (id: string, batting: Partial<PlayerStats['batting']>): Appearance => ({
    matchId: id,
    playedAt: '2026-12-01T10:00:00Z',
    opponent: 'Tigers',
    team: 'Lions',
    tournament: null,
    ballsPerOver: 6,
    figures: figures({ batting }),
    result: null,
    playerOfMatch: false,
    balls: null,
  });

  it('scales the runs to the best score and marks not outs', () => {
    const bars = formBars([
      match('a', { innings: 1, runs: 38, balls: 22, notOuts: 1 }),
      match('b', { innings: 1, runs: 52, balls: 30 }),
      match('c', { innings: 1, runs: 0, balls: 2 }),
    ]);
    expect(bars.map((b) => [b.label, Math.round(b.height * 100)])).toEqual([
      ['38*', 73],
      ['52', 100],
      ['0', 0],
    ]);
  });

  it('shows a dash for a match without an innings', () => {
    expect(formBars([match('a', {})])).toEqual([
      { matchId: 'a', label: '–', height: 0, opponent: 'Tigers' },
    ]);
  });
});
