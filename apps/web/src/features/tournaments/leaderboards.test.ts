import type { PlayerStats, TournamentRecords } from '@cricoraa/engine';
import { describe, expect, it } from 'vitest';
import {
  awardRows,
  boardUnit,
  boardValue,
  cardData,
  customAwardKey,
  figureLines,
  minimumsText,
  recordLines,
  suggestionText,
  type SavedAward,
} from './leaderboards';

const player = (over: Partial<PlayerStats> = {}): PlayerStats => ({
  playerId: 'p1',
  teamId: 't1',
  matches: 3,
  batting: {
    innings: 3,
    notOuts: 1,
    runs: 120,
    balls: 80,
    fours: 10,
    sixes: 4,
    highest: { runs: 64, notOut: true },
    fifties: 1,
    hundreds: 0,
    ducks: 0,
    fastestFifty: 30,
  },
  bowling: {
    innings: 2,
    legalBalls: 45,
    runs: 50,
    wickets: 3,
    maidens: 1,
    dotBalls: 20,
    wides: 2,
    noBalls: 0,
    best: { wickets: 2, runs: 18 },
    threeWickets: 0,
    fiveWickets: 0,
    hatTricks: 0,
  },
  fielding: { catches: 2, runOuts: 1, stumpings: 0, keeperCatches: 0 },
  impact: 148.6,
  ...over,
});

describe('board figures', () => {
  it('rounds each kind as it is read', () => {
    expect(boardValue('strikeRate', 507.6923)).toBe('507.7');
    expect(boardValue('economy', 6.25)).toBe('6.25');
    expect(boardValue('impact', 148.6)).toBe('149');
    expect(boardValue('runs', 66)).toBe('66');
    expect(boardUnit('wickets', 1)).toBe('wicket');
    expect(boardUnit('sixes', 2)).toBe('sixes');
  });

  it('says who qualifies for the rate boards', () => {
    const m = { ballsFaced: 30, ballsBowled: 15 };
    expect(minimumsText('strikeRate', m)).toBe('At least 30 balls faced.');
    expect(minimumsText('economy', m)).toBe('At least 15 balls bowled.');
    expect(minimumsText('runs', m)).toBe(null);
  });

  it('suggestions say what they rest on', () => {
    expect(suggestionText('bestBatter', 66)).toBe('66 runs');
    expect(suggestionText('bestBowler', 1)).toBe('1 wicket');
    expect(suggestionText('bestEconomy', 6.25)).toBe('economy 6.25');
    expect(suggestionText('mvp', 148.6)).toBe('149 impact points');
  });
});

describe('figureLines', () => {
  it('a line for each thing the player did', () => {
    expect(figureLines(player(), 6)).toEqual([
      'Batting: 120 runs in 3 innings · best 64* · average 60.0 · strike rate 150.0 · 10 fours, 4 sixes · 50s 1, 100s 0',
      'Bowling: 3 wickets for 50 · 7.3 overs · best 2/18 · economy 6.67 · 20 dot balls · 1 maiden',
      'Fielding: 2 catches, 1 run out',
      'Impact: 149 in 3 matches',
    ]);
  });

  it('leaves out what the player didn’t do', () => {
    const fielder = player({
      batting: { ...player().batting, innings: 0 },
      bowling: { ...player().bowling, innings: 0 },
      fielding: { catches: 1, runOuts: 0, stumpings: 0, keeperCatches: 0 },
      matches: 1,
    });
    expect(figureLines(fielder, 6)).toEqual(['Fielding: 1 catch', 'Impact: 149 in 1 match']);
  });
});

describe('recordLines', () => {
  const none: TournamentRecords = {
    highestTotal: null,
    lowestTotal: null,
    biggestWinByRuns: null,
    biggestWinByWickets: null,
    highestScore: null,
    bestBowling: null,
    highestPartnership: null,
    fastestFifty: null,
    mostSixesInInnings: null,
  };
  const name = (id: string) => id.toUpperCase();

  it('writes each record that has been set', () => {
    const lines = recordLines(
      {
        ...none,
        highestTotal: { matchId: 'm', teamId: 'lions', runs: 55, wickets: 1, legalBalls: 12 },
        biggestWinByWickets: { matchId: 'm', teamId: 'tigers', wickets: 2, ballsRemaining: 9 },
        highestScore: { matchId: 'm', playerId: 'a1', runs: 54, balls: 10, notOut: false },
        highestPartnership: {
          matchId: 'm',
          teamId: 'tigers',
          runs: 55,
          balls: 11,
          batters: ['a1', 'a2'],
        },
      },
      name,
      name,
      6,
    );
    expect(lines).toEqual([
      { label: 'Highest total', text: 'LIONS 55/1 (2.0 ov)' },
      { label: 'Biggest win chasing', text: 'TIGERS by 2 wickets with 9 balls left' },
      { label: 'Highest score', text: 'A1 54 (10 balls)' },
      { label: 'Highest partnership', text: '55 runs (11 balls), A1 and A2' },
    ]);
    expect(recordLines(none, name, name, 6)).toEqual([]);
  });
});

describe('awards', () => {
  const saved = (award: string, sort = 0): SavedAward => ({
    award,
    title: award === 'mvp' ? 'Most valuable player' : 'Emerging player',
    player_id: 'p1',
    suggested_player_id: null,
    note: null,
    sort_order: sort,
  });

  it('the app’s awards first, then the organizer’s own in the order added', () => {
    const rows = awardRows(
      { ...Object.fromEntries([['mvp', { playerIds: ['p1'], value: 10 }]]) } as never,
      [saved('custom-b', 2), saved('mvp'), saved('custom-a', 1)],
    );
    expect(rows.map((r) => r.award)).toEqual([
      'mvp',
      'bestBatter',
      'bestBowler',
      'bestFielder',
      'bestStrikeRate',
      'bestEconomy',
      'mostSixes',
      'custom-a',
      'custom-b',
    ]);
    expect(rows[0]).toMatchObject({
      suggestion: { playerIds: ['p1'] },
      saved: { player_id: 'p1' },
    });
    expect(rows[1]).toMatchObject({ suggestion: null, saved: null, custom: false });
    expect(rows.at(-1)!.custom).toBe(true);
  });

  it('makes a key for an award of the organizer’s own', () => {
    expect(customAwardKey('Emerging player!', [])).toBe('custom-emerging-player');
    expect(customAwardKey('Emerging player', ['custom-emerging-player'])).toBe(
      'custom-emerging-player-2',
    );
    expect(customAwardKey('खेल भावना', [])).toBe('custom-award');
  });
});

describe('cardData', () => {
  const name = (id: string) => ({ p1: 'Meg', p2: 'Nat' })[id] ?? id;
  const team = (id: string) => (id === 'p1' ? 'Delhi' : null);
  const base = {
    name: 'Cup',
    details: null,
    champion: 'Delhi',
    playerName: name,
    teamOf: team,
  };
  const p2 = player({
    playerId: 'p2',
    batting: { ...player().batting, runs: 90 },
    bowling: { ...player().bowling, wickets: 5 },
  });

  it('shows the confirmed awards', () => {
    const rows = awardRows(null, [
      {
        award: 'mvp',
        title: 'Most valuable player',
        player_id: 'p1',
        suggested_player_id: 'p1',
        note: null,
        sort_order: 0,
      },
    ]);
    expect(cardData({ ...base, awards: rows, players: [player(), p2] }).awards).toEqual([
      { title: 'Most valuable player', winner: 'Meg (Delhi)' },
    ]);
  });

  it('has the top run scorer and wicket taker for before the awards', () => {
    expect(cardData({ ...base, awards: awardRows(null, []), players: [player(), p2] })).toEqual({
      ...{ name: 'Cup', details: null, champion: 'Delhi', awards: [] },
      leaders: [
        { title: 'Most runs', winner: 'Meg (Delhi) · 120 runs' },
        { title: 'Most wickets', winner: 'Nat · 5 wickets' },
      ],
    });
  });
});
