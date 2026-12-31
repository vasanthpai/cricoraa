import type { PlayerStats } from '@cricoraa/engine';
import type { Appearance } from '../players/career';

type Over = {
  batting?: Partial<PlayerStats['batting']>;
  bowling?: Partial<PlayerStats['bowling']>;
  fielding?: Partial<PlayerStats['fielding']>;
};

/** A match on a player page, for tests: nothing done unless `over` says so. */
export function appearance(
  matchId: string,
  playedAt: string,
  over: Over = {},
  more: Partial<Appearance> = {},
): Appearance {
  return {
    matchId,
    playedAt,
    opponent: 'Hillview CC',
    team: 'Lakeside XI',
    tournament: null,
    ballsPerOver: 6,
    result: 'Lakeside XI won by 18 runs',
    playerOfMatch: false,
    balls: null,
    figures: {
      playerId: 'p1',
      teamId: 't1',
      matches: 1,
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
    },
    ...more,
  };
}

/** An innings of `runs` off `balls`, out unless `notOut`. */
export const innings = (runs: number, balls: number, notOut = false): Over['batting'] => ({
  innings: 1,
  notOuts: notOut ? 1 : 0,
  runs,
  balls,
  highest: { runs, notOut },
  fifties: runs >= 50 && runs < 100 ? 1 : 0,
  hundreds: runs >= 100 ? 1 : 0,
});

/** A spell of `wickets` for `runs` in `legalBalls`. */
export const spell = (wickets: number, runs: number, legalBalls = 24): Over['bowling'] => ({
  innings: 1,
  legalBalls,
  runs,
  wickets,
  best: { wickets, runs },
  threeWickets: wickets >= 3 && wickets < 5 ? 1 : 0,
  fiveWickets: wickets >= 5 ? 1 : 0,
});
