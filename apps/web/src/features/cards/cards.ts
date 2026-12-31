import {
  addPlayerStats,
  battingAverage,
  economy,
  formatOvers,
  strikeRate,
  type PlayerStats,
} from '@cricoraa/engine';
import { formText, type Appearance } from '../players/career';
import { cardDate, type Badge } from './badges';
import type { BallMark } from './balls';

export type Stat = { label: string; value: string };

export type MilestoneKind = 'hundred' | 'fifty' | 'hatTrick' | 'fiveWickets' | 'playerOfMatch';

/** A card for one big moment in one match (the scoreboard look, direction A of the mockup). */
export type MilestoneCard = {
  key: string;
  kind: MilestoneKind;
  /** "First fifty", "Hundred", "Five wickets", "Hat-trick", "Player of the match". */
  title: string;
  /** The big figure: "52" or "5/18". */
  score: string;
  notOut: boolean;
  /** Beside the score: "(34)" balls, or "(4.0)" overs. */
  aside: string;
  stats: Stat[];
  balls: BallMark[];
  ballsTitle: string;
  /** "Lakeside XI v Hillview CC · 14 Dec 2026". */
  match: string;
  tournament: string | null;
  /** The scorer also named them player of the match (shown as a tag). */
  playerOfMatch: boolean;
  /** "Fifty up off 32 balls", else the result. */
  note: string;
  /** For the list on the player page: "52* off 34 v Hillview CC". */
  summary: string;
  playedAt: string;
};

/** A season in one card (direction C of the mockup): a calendar year of matches. */
export type SeasonCard = {
  key: string;
  /** "Season 2026". */
  title: string;
  /** The tournament when every match of the year was in the same one. */
  tournament: string | null;
  team: string;
  stats: Stat[];
  /** The last five innings batted, oldest first; height is against the best of them. */
  form: { label: string; height: number; fifty: boolean }[];
  /** Badges first earned that year. */
  badges: Badge[];
  /** "312 runs, 8 wickets in 9 matches". */
  summary: string;
};

const one = (n: number | null) => (n === null ? '–' : n.toFixed(1));
const two = (n: number | null) => (n === null ? '–' : n.toFixed(2));
const plural = (n: number, word: string, words = `${word}s`) => `${n} ${n === 1 ? word : words}`;

const isFifty = (f: PlayerStats) => f.batting.fifties + f.batting.hundreds > 0;
const isBowlingMilestone = (f: PlayerStats) => f.bowling.fiveWickets > 0 || f.bowling.hatTricks > 0;

/** Every milestone card, newest first: the matches with something worth sharing. */
export function milestoneCards(appearances: readonly Appearance[]): MilestoneCard[] {
  // "First" goes on the oldest fifty and the oldest hundred.
  const oldest = [...appearances].reverse();
  const firstFifty = oldest.find((a) => isFifty(a.figures))?.matchId;
  const firstHundred = oldest.find((a) => a.figures.batting.hundreds > 0)?.matchId;

  return appearances.flatMap((a) => {
    const f = a.figures;
    const base = {
      balls: [] as BallMark[],
      match: `${a.team} v ${a.opponent} · ${cardDate(a.playedAt)}`,
      tournament: a.tournament,
      playerOfMatch: a.playerOfMatch,
      playedAt: a.playedAt,
    };
    const result = a.result ?? '';
    const cards: MilestoneCard[] = [];
    if (isFifty(f)) cards.push(battingCard(a, base, result, firstFifty, firstHundred));
    if (isBowlingMilestone(f)) cards.push(bowlingCard(a, base, result));
    if (cards.length === 0 && a.playerOfMatch) cards.push(awardCard(a, base, result));
    return cards;
  });
}

type Base = Pick<MilestoneCard, 'balls' | 'match' | 'tournament' | 'playerOfMatch' | 'playedAt'>;

function battingCard(
  a: Appearance,
  base: Base,
  result: string,
  firstFifty: string | undefined,
  firstHundred: string | undefined,
): MilestoneCard {
  const bat = a.figures.batting;
  const hundred = bat.hundreds > 0;
  const first = hundred ? a.matchId === firstHundred : a.matchId === firstFifty;
  const notOut = bat.notOuts > 0;
  return {
    ...base,
    key: `${a.matchId}:bat`,
    kind: hundred ? 'hundred' : 'fifty',
    title: hundred ? (first ? 'First hundred' : 'Hundred') : first ? 'First fifty' : 'Fifty',
    score: String(bat.runs),
    notOut,
    aside: `(${bat.balls})`,
    stats: [
      { label: 'Balls', value: String(bat.balls) },
      { label: 'Fours', value: String(bat.fours) },
      { label: 'Sixes', value: String(bat.sixes) },
      { label: 'Strike rate', value: one(strikeRate(bat)) },
    ],
    balls: a.balls?.batting ?? [],
    ballsTitle: 'Every ball of the innings',
    note: bat.fastestFifty !== null ? `Fifty up off ${plural(bat.fastestFifty, 'ball')}` : result,
    summary: `${bat.runs}${notOut ? '*' : ''} off ${bat.balls} v ${a.opponent}`,
  };
}

function bowlingCard(a: Appearance, base: Base, result: string): MilestoneCard {
  const bowl = a.figures.bowling;
  const figures = `${bowl.wickets}/${bowl.runs}`;
  const hatTrick = bowl.hatTricks > 0;
  return {
    ...base,
    key: `${a.matchId}:bowl`,
    kind: hatTrick ? 'hatTrick' : 'fiveWickets',
    title: hatTrick ? 'Hat-trick' : 'Five wickets',
    score: figures,
    notOut: false,
    aside: `(${formatOvers(bowl.legalBalls, a.ballsPerOver)})`,
    stats: [
      { label: 'Overs', value: formatOvers(bowl.legalBalls, a.ballsPerOver) },
      { label: 'Maidens', value: String(bowl.maidens) },
      { label: 'Dot balls', value: String(bowl.dotBalls) },
      { label: 'Economy', value: two(economy(bowl, a.ballsPerOver)) },
    ],
    balls: a.balls?.bowling ?? [],
    ballsTitle: 'Every ball of the spell',
    note: result,
    summary: `${figures} v ${a.opponent}`,
  };
}

function awardCard(a: Appearance, base: Base, result: string): MilestoneCard {
  const { batting: bat, bowling: bowl, fielding } = a.figures;
  // The bigger part of the day leads: wickets when they matter more than the runs.
  const bowlingLed = bowl.wickets >= 2 && bowl.wickets * 20 > bat.runs;
  const batted = bat.innings > 0 && (bat.balls > 0 || bat.notOuts === 0);
  const leadBat = batted && !bowlingLed;
  return {
    ...base,
    key: `${a.matchId}:award`,
    kind: 'playerOfMatch',
    title: 'Player of the match',
    score: leadBat || bowl.innings === 0 ? String(bat.runs) : `${bowl.wickets}/${bowl.runs}`,
    notOut: leadBat && bat.notOuts > 0,
    aside:
      leadBat || bowl.innings === 0
        ? `(${bat.balls})`
        : `(${formatOvers(bowl.legalBalls, a.ballsPerOver)})`,
    stats: [
      { label: 'Runs', value: batted ? String(bat.runs) : '–' },
      { label: 'Strike rate', value: batted ? one(strikeRate(bat)) : '–' },
      { label: 'Wickets', value: bowl.innings > 0 ? String(bowl.wickets) : '–' },
      { label: 'Catches', value: String(fielding.catches) },
    ],
    balls: (leadBat || bowl.innings === 0 ? a.balls?.batting : a.balls?.bowling) ?? [],
    ballsTitle:
      leadBat || bowl.innings === 0 ? 'Every ball of the innings' : 'Every ball of the spell',
    playerOfMatch: false,
    note: result,
    summary: `${formText(a.figures, a.ballsPerOver)} v ${a.opponent}`,
  };
}

/** One card per calendar year with a match, newest first. */
export function seasonCards(
  appearances: readonly Appearance[],
  badges: readonly Badge[],
): SeasonCard[] {
  const years = new Map<string, Appearance[]>();
  for (const a of appearances) {
    const year = String(new Date(a.playedAt).getFullYear());
    years.set(year, [...(years.get(year) ?? []), a]);
  }
  return [...years].map(([year, matches]) => {
    const f = matches.map((a) => a.figures).reduce((x, y) => addPlayerStats(x, y));
    const bat = f.batting;
    const bowl = f.bowling;
    const tournaments = new Set(matches.map((a) => a.tournament));
    const innings = matches
      .filter((a) => a.figures.batting.innings > 0)
      .slice(0, 5)
      .reverse();
    const best = Math.max(1, ...innings.map((a) => a.figures.batting.runs));
    return {
      key: `season:${year}`,
      title: `Season ${year}`,
      tournament: tournaments.size === 1 ? [...tournaments][0]! : null,
      team: matches[0]!.team,
      stats: [
        { label: 'Matches', value: String(matches.length) },
        { label: 'Runs', value: bat.innings > 0 ? String(bat.runs) : '–' },
        { label: 'Average', value: bat.innings > 0 ? two(battingAverage(bat)) : '–' },
        { label: 'Strike rate', value: bat.innings > 0 ? one(strikeRate(bat)) : '–' },
        { label: 'Wickets', value: bowl.innings > 0 ? String(bowl.wickets) : '–' },
        {
          label: 'Best bowling',
          value: bowl.best ? `${bowl.best.wickets}/${bowl.best.runs}` : '–',
        },
      ],
      form: innings.map((a) => {
        const b = a.figures.batting;
        return {
          label: `${b.runs}${b.notOuts > 0 ? '*' : ''}`,
          height: b.runs / best,
          fifty: b.runs >= 50,
        };
      }),
      badges: badges.filter(
        (b) => b.earnedAt && String(new Date(b.earnedAt).getFullYear()) === year,
      ),
      summary: seasonLine(f, matches.length),
    };
  });
}

/** "312 runs, 8 wickets in 9 matches"; a player who only fielded: "3 matches". */
function seasonLine(f: PlayerStats, matches: number): string {
  const parts: string[] = [];
  if (f.batting.innings > 0) parts.push(plural(f.batting.runs, 'run'));
  if (f.bowling.innings > 0) parts.push(plural(f.bowling.wickets, 'wicket'));
  const played = plural(matches, 'match', 'matches');
  return parts.length > 0 ? `${parts.join(', ')} in ${played}` : played;
}
