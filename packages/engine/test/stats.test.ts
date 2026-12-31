import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import {
  addPlayerStats,
  battingAverage,
  careerStats,
  economy,
  leaderboard,
  matchStats,
  rateMinimums,
  strikeRate,
  suggestAwards,
  tournamentStats,
  type PlayerStats,
  type StatsMatch,
} from '../src/stats';
import { batterIn, bowled, bowler, conditions, dot, repeat, runs, start, wide } from './helpers';

const weights = getTournamentRulesPreset('standard').awards.impact;
/** Two overs a side, three players a side (all out at two wickets), no bowling limit. */
const twoOvers = conditions('t5', {
  oversPerInnings: 2,
  playersPerSide: 3,
  maxOversPerBowler: null,
});
const four = () => runs(4, true);
const six = () => runs(6, true);
const wicket = (kind: string, playerOutId: string, fielderId?: string): MatchEventInput =>
  ({ type: 'ball', wicket: { kind, playerOutId, ...(fielderId && { fielderId }) } }) as never;

const match = (
  id: string,
  teams: StatsMatch['teams'],
  events: MatchEventInput[],
  keepers?: StatsMatch['keepers'],
): StatsMatch => ({
  id,
  teams,
  conditions: twoOvers,
  events: events.map(parseMatchEvent),
  ...(keepers && { keepers }),
});

/*
 * M1, Lions (h1–h3) v Tigers (a1–a3). Lions 11/1 in 2 overs, Tigers 13/0 off 3 balls.
 *   Over 1, a1: h1 4, 6, 1; h2 dot, caught by a3 (the keeper); h3 dot.   11 runs, 3 dots.
 *   Over 2, a2: h1 six dots: a maiden.
 *   Chase, h1 bowling: a1 6, 4, 2 to reach 12. Tigers win by 2 wickets with 9 balls left.
 */
const m1 = match(
  'm1',
  { home: 'Lions', away: 'Tigers' },
  [
    start('home', 'h1', 'h2', 'a1'),
    four(),
    six(),
    runs(1),
    dot(),
    wicket('caught', 'h2', 'a3'),
    batterIn('h3'),
    dot(),
    bowler('a2'),
    ...repeat(6, dot),
    start('away', 'a1', 'a2', 'h1'),
    six(),
    four(),
    runs(2),
  ],
  { away: 'a3' },
);

/*
 * M2, Tigers (home) v Lions (away). Tigers 55/1, Lions 0/2 all out off 7 balls.
 *   Over 1, h2: a1 six sixes.
 *   Over 2, h3: a2 1; a1 6, 6, 6 (fifty off his 9th ball), stumped by h1 (keeper) off his 10th;
 *   a3 dot.
 *   Chase, over 1, a2: h1 bowled first ball; h3 five dots: a maiden with a wicket.
 *   Over 2, a3: h2 run out by a1 off the first ball. Tigers win by 55 runs.
 */
const m2 = match('m2', { home: 'Tigers', away: 'Lions' }, [
  start('home', 'a1', 'a2', 'h2'),
  ...repeat(6, six),
  bowler('h3'),
  runs(1),
  six(),
  six(),
  six(),
  wicket('stumped', 'a1', 'h1'),
  batterIn('a3'),
  dot(),
  start('away', 'h1', 'h2', 'a2'),
  bowled('h1'),
  batterIn('h3'),
  ...repeat(5, dot),
  bowler('a3'),
  wicket('runOut', 'h2', 'a1'),
]);

function stats() {
  const r = tournamentStats([m1, m2], weights);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const player = (id: string): PlayerStats => stats().players.find((p) => p.playerId === id)!;

describe('tournamentStats: batting', () => {
  it('adds up innings, not outs, runs, balls, boundaries and the best score', () => {
    expect(player('a1')).toMatchObject({
      teamId: 'Tigers',
      matches: 2,
      batting: {
        innings: 2,
        notOuts: 1,
        runs: 66,
        balls: 13,
        fours: 1,
        sixes: 10,
        highest: { runs: 54, notOut: false },
        fifties: 1,
        hundreds: 0,
        ducks: 0,
        fastestFifty: 9,
      },
    });
    expect(player('h1').batting).toMatchObject({
      innings: 2,
      notOuts: 1,
      runs: 11,
      balls: 10,
      fours: 1,
      sixes: 1,
      highest: { runs: 11, notOut: true },
      ducks: 1,
      fastestFifty: null,
    });
  });

  it('counts a duck only when out, and a non-striker who faced nothing as a not-out innings', () => {
    expect(player('h2').batting).toMatchObject({ innings: 2, notOuts: 0, runs: 0, ducks: 2 });
    expect(player('h3').batting).toMatchObject({ innings: 2, notOuts: 2, balls: 6, ducks: 0 });
    expect(player('a2').batting).toMatchObject({ innings: 2, notOuts: 2, runs: 1, balls: 1 });
    expect(player('a3').batting).toMatchObject({ innings: 1, notOuts: 1, balls: 1 });
  });

  it('works out average and strike rate, with no average until a batter is out', () => {
    expect(battingAverage(player('a1').batting)).toBe(66);
    expect(strikeRate(player('a1').batting)).toBeCloseTo(507.692, 3);
    expect(battingAverage(player('h3').batting)).toBe(null);
    expect(strikeRate({ ...player('h3').batting, balls: 0 })).toBe(null);
  });
});

describe('tournamentStats: bowling and fielding', () => {
  it('counts balls, runs, wickets, dot balls, maidens and best figures', () => {
    expect(player('a2').bowling).toEqual({
      innings: 2,
      legalBalls: 12,
      runs: 0,
      wickets: 1,
      maidens: 2,
      dotBalls: 12,
      wides: 0,
      noBalls: 0,
      best: { wickets: 1, runs: 0 },
      threeWickets: 0,
      fiveWickets: 0,
      hatTricks: 0,
    });
    expect(player('a1').bowling).toMatchObject({
      legalBalls: 6,
      runs: 11,
      wickets: 1,
      dotBalls: 3,
      maidens: 0,
    });
    // A stumping is the bowler's wicket; a run out isn't.
    expect(player('h3').bowling).toMatchObject({ runs: 19, wickets: 1, dotBalls: 2 });
    expect(player('a3').bowling).toMatchObject({ legalBalls: 1, wickets: 0, dotBalls: 1 });
  });

  it('works out economy per over', () => {
    expect(economy(player('a1').bowling, 6)).toBe(11);
    expect(economy(player('h2').bowling, 6)).toBe(36);
    expect(economy({ ...player('h2').bowling, legalBalls: 0 }, 6)).toBe(null);
  });

  it('credits catches, run outs and stumpings, and the keeper’s catches', () => {
    expect(player('a3').fielding).toEqual({
      catches: 1,
      runOuts: 0,
      stumpings: 0,
      keeperCatches: 1,
    });
    expect(player('h1').fielding).toMatchObject({ stumpings: 1, catches: 0 });
    expect(player('a1').fielding).toMatchObject({ runOuts: 1 });
  });
});

describe('matchStats: hat-tricks', () => {
  /*
   * Lions (h1–h8) bat for three overs.
   *   Over 1, a1: four dots, then h1 and h3 bowled with the last two balls.
   *   Over 2, a2: h2 and h5 bowled, h6 run out, h7 bowled, two dots. Three wickets for a2,
   *   but the run out in between breaks the run.
   *   Over 3, a1: a wide, then h4 bowled: a1's third wicket in three deliveries, across his
   *   overs. The wide doesn't count as a delivery that breaks it. Lions all out.
   */
  const longer = conditions('t5', {
    oversPerInnings: 3,
    playersPerSide: 8,
    maxOversPerBowler: null,
  });
  const m3: StatsMatch = {
    id: 'm3',
    teams: { home: 'Lions', away: 'Tigers' },
    conditions: longer,
    events: [
      start('home', 'h1', 'h2', 'a1'),
      ...repeat(4, dot),
      bowled('h1'),
      batterIn('h3'),
      bowled('h3'),
      batterIn('h4'),
      bowler('a2'),
      bowled('h2'),
      batterIn('h5'),
      bowled('h5'),
      batterIn('h6'),
      wicket('runOut', 'h6', 'a1'),
      batterIn('h7'),
      bowled('h7'),
      batterIn('h8'),
      dot(),
      dot(),
      bowler('a1'),
      wide(),
      bowled('h4'),
    ].map(parseMatchEvent),
  };

  function figures(id: string) {
    const r = matchStats(m3, weights);
    if (!r.ok) throw new Error(r.error.message);
    return r.value.players.find((p) => p.playerId === id)!.bowling;
  }

  it('counts three wickets in a row by one bowler, across his overs and past a wide', () => {
    expect(figures('a1')).toMatchObject({ wickets: 3, hatTricks: 1 });
  });

  it('does not count three wickets broken by a ball without one', () => {
    expect(figures('a2')).toMatchObject({ wickets: 3, hatTricks: 0 });
  });
});

describe('tournamentStats: records', () => {
  it('finds the totals, margins, best performances and partnerships', () => {
    expect(stats().records).toEqual({
      highestTotal: { matchId: 'm2', teamId: 'Tigers', runs: 55, wickets: 1, legalBalls: 12 },
      lowestTotal: { matchId: 'm2', teamId: 'Lions', runs: 0, wickets: 2, legalBalls: 7 },
      biggestWinByRuns: { matchId: 'm2', teamId: 'Tigers', runs: 55 },
      biggestWinByWickets: { matchId: 'm1', teamId: 'Tigers', wickets: 2, ballsRemaining: 9 },
      highestScore: { matchId: 'm2', playerId: 'a1', runs: 54, balls: 10, notOut: false },
      bestBowling: { matchId: 'm2', playerId: 'a2', wickets: 1, runs: 0 },
      highestPartnership: {
        matchId: 'm2',
        teamId: 'Tigers',
        runs: 55,
        balls: 11,
        batters: ['a1', 'a2'],
      },
      fastestFifty: { matchId: 'm2', playerId: 'a1', balls: 9 },
      mostSixesInInnings: { matchId: 'm2', playerId: 'a1', sixes: 9 },
    });
  });

  it('best bowling needs a wicket', () => {
    const r = tournamentStats(
      [match('m4', { home: 'A', away: 'B' }, [start('home', 'h1', 'h2', 'a1'), four()])],
      weights,
    );
    expect(r.ok && r.value.records.bestBowling).toBe(null);
  });

  it('a chase that is still going isn’t a completed total', () => {
    const r = tournamentStats(
      [match('m3', { home: 'A', away: 'B' }, [start('home', 'h1', 'h2', 'a1'), runs(1)])],
      weights,
    );
    expect(r.ok && r.value.records.lowestTotal).toBe(null);
    expect(r.ok && r.value.records.highestTotal?.runs).toBe(1);
  });

  it('reports a match that doesn’t replay', () => {
    const broken = match('bad', { home: 'A', away: 'B' }, [runs(1)]);
    const r = tournamentStats([m1, broken], weights);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.message).toMatch(/bad/);
  });
});

describe('impact score', () => {
  // M1: 23 runs off 15 balls, 23/15 a ball. M2: 55 off 19.
  it('scores a match by hand', () => {
    const r = matchStats(m1, weights);
    if (!r.ok) throw new Error(r.error.message);
    const impact = (id: string) => r.value.players.find((p) => p.playerId === id)!.impact;
    // h1: 11 + four 1 + six 2 + 0.5 × (11 − 13.8) = 12.6; bowling 3 × 23/15 − 12 = −7.4.
    expect(impact('h1')).toBeCloseTo(5.2, 6);
    // a2: 6 dots + a maiden 12 + runs saved 6 × 23/15 = 27.2.
    expect(impact('a2')).toBeCloseTo(27.2, 6);
    // a3: a catch.
    expect(impact('a3')).toBe(8);
    // a1: 12 + four 1 + six 2 + 0.5 × (12 − 4.6) = 18.7; wicket 25 + 3 dots + (9.2 − 11) = 26.2.
    expect(impact('a1')).toBeCloseTo(44.9, 6);
    expect(r.value.players[0]!.playerId).toBe('a1');
  });

  it('adds the matches up', () => {
    // a1 in M2: 54 off 10 + 9 sixes 18 + fifty 8 + 0.5 × (54 − 10 × 55/19) + run out 8.
    const m2a1 = 54 + 18 + 8 + 0.5 * (54 - (10 * 55) / 19) + 8;
    expect(player('a1').impact).toBeCloseTo(44.9 + m2a1, 6);
  });

  it('follows the tournament’s weights', () => {
    const r = matchStats(m1, { ...weights, catch: 20 });
    expect(r.ok && r.value.players.find((p) => p.playerId === 'a3')!.impact).toBe(20);
  });
});

describe('leaderboards and awards', () => {
  const players = () => stats().players;
  const ids = (rows: { playerId: string; rank: number }[]) => rows.map((r) => [r.playerId, r.rank]);

  it('most runs and most wickets (then the better economy)', () => {
    expect(ids(leaderboard(players(), 'runs'))).toEqual([
      ['a1', 1],
      ['h1', 2],
      ['a2', 3],
    ]);
    const wickets = leaderboard(players(), 'wickets');
    expect(ids(wickets)).toEqual([
      ['a2', 1],
      ['a1', 2],
      ['h3', 3],
    ]);
    expect(wickets[0]!.value).toBe(1);
  });

  it('strike rate and economy only list players who faced or bowled enough', () => {
    const minimums = { ballsFaced: 5, ballsBowled: 6 };
    expect(ids(leaderboard(players(), 'strikeRate', { minimums }))).toEqual([
      ['a1', 1],
      ['h1', 2],
      ['h3', 3],
    ]);
    const econ = leaderboard(players(), 'economy', { minimums });
    expect(ids(econ)).toEqual([
      ['a2', 1],
      ['a1', 2],
      ['h3', 3],
      ['h2', 4],
    ]);
    expect(econ.map((r) => r.value)).toEqual([0, 11, 19, 36]);
  });

  it('players level on every count share a place', () => {
    // One dismissal each: the catch comes first, then the stumping and the run out share 2nd.
    expect(ids(leaderboard(players(), 'dismissals'))).toEqual([
      ['a3', 1],
      ['a1', 2],
      ['h1', 2],
    ]);
  });

  it('keeps to the limit, and the sixes and impact boards', () => {
    expect(ids(leaderboard(players(), 'sixes'))).toEqual([
      ['a1', 1],
      ['h1', 2],
    ]);
    expect(leaderboard(players(), 'runs', { limit: 1 })).toHaveLength(1);
    expect(leaderboard(players(), 'impact')[0]!.playerId).toBe('a1');
  });

  it('suggests every award, with ties left for the organizer', () => {
    const awards = suggestAwards(players(), { ballsFaced: 5, ballsBowled: 6 });
    expect(awards).toMatchObject({
      bestBatter: { playerIds: ['a1'], value: 66 },
      bestBowler: { playerIds: ['a2'], value: 1 },
      bestFielder: { playerIds: ['a3'], value: 1 },
      bestStrikeRate: { playerIds: ['a1'] },
      bestEconomy: { playerIds: ['a2'], value: 0 },
      mostSixes: { playerIds: ['a1'], value: 10 },
      mvp: { playerIds: ['a1'] },
    });
    const tied = suggestAwards(
      players().map((p) => (p.playerId === 'h1' ? { ...p, fielding: player('a3').fielding } : p)),
      { ballsFaced: 5, ballsBowled: 6 },
    );
    expect(tied.bestFielder?.playerIds).toEqual(['a3', 'h1']);
  });

  it('minimums come from the rules, or from the format', () => {
    const rules = getTournamentRulesPreset('standard');
    expect(rateMinimums(rules, conditions('t20'))).toEqual({ ballsFaced: 120, ballsBowled: 60 });
    expect(rateMinimums(rules, conditions('t5'))).toEqual({ ballsFaced: 30, ballsBowled: 15 });
    const set = { ...rules, stats: { minBallsFaced: 50, minBallsBowled: null } };
    expect(rateMinimums(set, conditions('t5'))).toEqual({ ballsFaced: 50, ballsBowled: 15 });
  });
});

describe('careerStats', () => {
  const career = (matches: StatsMatch[], ids: string[]) => {
    const r = careerStats(matches, ids, weights);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  };

  it('adds up a player’s matches like the tournament figures, and keeps each match', () => {
    const c = career([m1, m2], ['h1']);
    expect(c.career).toEqual(player('h1'));
    expect(c.matches.map((m) => m.matchId)).toEqual(['m1', 'm2']);
    expect(c.matches[0]!.figures.batting).toMatchObject({ runs: 11, balls: 9, notOuts: 1 });
    expect(c.matches[1]!.figures.batting).toMatchObject({ runs: 0, ducks: 1 });
    expect(c.matches[1]!.figures.fielding).toMatchObject({ stumpings: 1, keeperCatches: 0 });
  });

  it('adds two matches’ figures the same way, for a season', () => {
    const c = career([m1, m2], ['a1']);
    const [first, second] = c.matches.map((m) => m.figures);
    expect(addPlayerStats(first!, second!)).toEqual(c.career);
  });

  it('puts together one person’s records: the same account in different teams', () => {
    // In M2 the same person plays under another record, p9.
    const asP9 = {
      ...m2,
      events: JSON.parse(JSON.stringify(m2.events).replaceAll('"h1"', '"p9"')),
    };
    const c = career([m1, asP9], ['h1', 'p9']);
    expect(c.career).toEqual({ ...player('h1'), playerId: 'h1' });
    expect(c.matches).toHaveLength(2);
  });

  it('skips matches the player had no part in, and has no career before a first match', () => {
    expect(career([m1, m2], ['h1', 'nobody']).matches).toHaveLength(2);
    expect(career([m1, m2], ['nobody'])).toEqual({ career: null, matches: [] });
  });
});
