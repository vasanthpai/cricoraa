import {
  battingAverage,
  bowlingAverage,
  bowlingStrikeRate,
  economy,
  formatOvers,
  strikeRate,
  type PlayerStats,
} from '@cricoraa/engine';
import type { PlayerBalls } from '../cards/balls';

/** One match the player took part in, newest first on the page. */
export type Appearance = {
  matchId: string;
  /** When it was played (scheduled time, else when it was created). */
  playedAt: string;
  opponent: string;
  /** The player's own team in that match. */
  team: string;
  tournament: string | null;
  ballsPerOver: number;
  figures: PlayerStats;
  /** "Lions won by 25 runs"; null until the match has a result. */
  result: string | null;
  /** The scorer named this player the player of the match. */
  playerOfMatch: boolean;
  /** Every ball faced and bowled, for player cards; kept only for a match with a milestone. */
  balls: PlayerBalls | null;
};

const one = (n: number | null) => (n === null ? '–' : n.toFixed(1));
const two = (n: number | null) => (n === null ? '–' : n.toFixed(2));
const plural = (n: number, word: string, words = `${word}s`) => `${n} ${n === 1 ? word : words}`;

/**
 * One match in a line: "34* (20) · 2/18 (3) · 1 catch". A batter who didn't face a ball and
 * wasn't out is left out; a player who only fielded gets "Fielded".
 */
export function formText(f: PlayerStats, ballsPerOver: number): string {
  const parts: string[] = [];
  const bat = f.batting;
  if (bat.innings > 0 && (bat.balls > 0 || bat.notOuts === 0)) {
    parts.push(`${bat.runs}${bat.notOuts > 0 ? '*' : ''} (${bat.balls})`);
  }
  const bowl = f.bowling;
  if (bowl.innings > 0) {
    parts.push(`${bowl.wickets}/${bowl.runs} (${formatOvers(bowl.legalBalls, ballsPerOver)})`);
  }
  const field = f.fielding;
  if (field.catches > 0) parts.push(plural(field.catches, 'catch', 'catches'));
  if (field.runOuts > 0) parts.push(plural(field.runOuts, 'run out'));
  if (field.stumpings > 0) parts.push(plural(field.stumpings, 'stumping'));
  return parts.length > 0 ? parts.join(' · ') : 'Fielded';
}

/** For a player without figures: never picked, or picked but yet to bat, bowl or field a ball. */
export function noFiguresText(namedIn: number): string {
  if (namedIn === 0) return 'No matches yet.';
  return `In the XI for ${plural(namedIn, 'match', 'matches')}, but yet to bat, bowl or take a catch.`;
}

/**
 * Overs in the career figures: the matches' own over length when they all agree, else six
 * (box cricket can bowl 5-ball overs; mixing them, a six-ball over is the common measure).
 */
export function careerBallsPerOver(appearances: readonly Appearance[]): number {
  const lengths = new Set(appearances.map((a) => a.ballsPerOver));
  return lengths.size === 1 ? [...lengths][0]! : 6;
}

export type Figure = { label: string; value: string };

/** The career batting table, or null before a first innings. */
export function battingFigures(p: PlayerStats): Figure[] | null {
  const b = p.batting;
  if (b.innings === 0) return null;
  return [
    { label: 'Matches', value: String(p.matches) },
    { label: 'Innings', value: String(b.innings) },
    { label: 'Not out', value: String(b.notOuts) },
    { label: 'Runs', value: String(b.runs) },
    {
      label: 'Highest',
      value: b.highest ? `${b.highest.runs}${b.highest.notOut ? '*' : ''}` : '–',
    },
    { label: 'Average', value: two(battingAverage(b)) },
    { label: 'Strike rate', value: one(strikeRate(b)) },
    { label: '50s / 100s', value: `${b.fifties} / ${b.hundreds}` },
    { label: '4s / 6s', value: `${b.fours} / ${b.sixes}` },
  ];
}

/** The career bowling table, or null if the player never bowled. */
export function bowlingFigures(p: PlayerStats, ballsPerOver: number): Figure[] | null {
  const b = p.bowling;
  if (b.innings === 0) return null;
  return [
    { label: 'Innings', value: String(b.innings) },
    { label: 'Overs', value: formatOvers(b.legalBalls, ballsPerOver) },
    { label: 'Wickets', value: String(b.wickets) },
    { label: 'Best', value: b.best ? `${b.best.wickets}/${b.best.runs}` : '–' },
    { label: 'Average', value: two(bowlingAverage(b)) },
    { label: 'Economy', value: two(economy(b, ballsPerOver)) },
    { label: 'Strike rate', value: one(bowlingStrikeRate(b)) },
    { label: '3w / 5w', value: `${b.threeWickets} / ${b.fiveWickets}` },
  ];
}

/** Catches, run outs and stumpings, or null with none. */
export function fieldingFigures(p: PlayerStats): Figure[] | null {
  const f = p.fielding;
  if (f.catches + f.runOuts + f.stumpings === 0) return null;
  return [
    { label: 'Catches', value: String(f.catches) },
    { label: 'Run outs', value: String(f.runOuts) },
    { label: 'Stumpings', value: String(f.stumpings) },
  ];
}

/** The six cards at the top of the page, a dash for what the player hasn't done yet. */
export function headlineFigures(p: PlayerStats): Figure[] {
  const bat = p.batting;
  const bowl = p.bowling;
  const batted = bat.innings > 0;
  const bowled = bowl.innings > 0;
  return [
    { label: 'Matches', value: String(p.matches) },
    { label: 'Runs', value: batted ? String(bat.runs) : '–' },
    { label: 'Average', value: batted ? two(battingAverage(bat)) : '–' },
    { label: 'Strike rate', value: batted ? one(strikeRate(bat)) : '–' },
    { label: 'Wickets', value: bowled ? String(bowl.wickets) : '–' },
    { label: 'Best', value: bowl.best ? `${bowl.best.wickets}/${bowl.best.runs}` : '–' },
  ];
}

export type FormBar = {
  matchId: string;
  /** "38*", "52", or a dash when the player didn't bat. */
  label: string;
  /** 0 to 1, against the best score shown. */
  height: number;
  opponent: string;
};

/** Recent form as bars of runs, in the order given (newest first). */
export function formBars(appearances: readonly Appearance[]): FormBar[] {
  const best = Math.max(1, ...appearances.map((a) => a.figures.batting.runs));
  return appearances.map((a) => {
    const bat = a.figures.batting;
    return {
      matchId: a.matchId,
      label: bat.innings > 0 ? `${bat.runs}${bat.notOuts > 0 ? '*' : ''}` : '–',
      height: bat.innings > 0 ? bat.runs / best : 0,
      opponent: a.opponent,
    };
  });
}
