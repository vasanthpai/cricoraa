import {
  battingAverage,
  economy,
  formatOvers,
  leaderboard,
  strikeRate,
  type AwardKey,
  type AwardSuggestion,
  type LeaderboardKind,
  type PlayerStats,
  type RateMinimums,
  type TournamentRecords,
} from '@cricoraa/engine';
import type { TournamentCardData } from './tournament-card';

/** The boards on the Stats tab, in order. */
export const BOARDS: { kind: LeaderboardKind; title: string }[] = [
  { kind: 'runs', title: 'Most runs' },
  { kind: 'wickets', title: 'Most wickets' },
  { kind: 'impact', title: 'Most valuable (impact)' },
  { kind: 'strikeRate', title: 'Best strike rate' },
  { kind: 'economy', title: 'Best economy' },
  { kind: 'sixes', title: 'Most sixes' },
  { kind: 'dismissals', title: 'Most dismissals' },
];

export const AWARD_TITLES: Record<AwardKey, string> = {
  mvp: 'Most valuable player',
  bestBatter: 'Best batter',
  bestBowler: 'Best bowler',
  bestFielder: 'Best fielder',
  bestStrikeRate: 'Best strike rate',
  bestEconomy: 'Best economy',
  mostSixes: 'Most sixes',
};
export const AWARD_KEYS = Object.keys(AWARD_TITLES) as AwardKey[];

export const isAwardKey = (award: string): award is AwardKey => award in AWARD_TITLES;

/** A board's figure as people read it: "66", "507.7", "6.25", "149". */
export function boardValue(kind: LeaderboardKind, value: number): string {
  if (kind === 'strikeRate') return value.toFixed(1);
  if (kind === 'economy') return value.toFixed(2);
  if (kind === 'impact') return String(Math.round(value));
  return String(value);
}

/** What the number is, for screen readers and the award line: "66 runs", "1 wicket". */
export function boardUnit(kind: LeaderboardKind, value: number): string {
  const plural = (one: string, many: string) => (value === 1 ? one : many);
  switch (kind) {
    case 'runs':
      return plural('run', 'runs');
    case 'wickets':
      return plural('wicket', 'wickets');
    case 'sixes':
      return plural('six', 'sixes');
    case 'dismissals':
      return plural('dismissal', 'dismissals');
    case 'strikeRate':
      return 'strike rate';
    case 'economy':
      return 'an over';
    case 'impact':
      return 'impact points';
  }
}

/** Who qualifies for the rate boards, said once under the board. */
export function minimumsText(kind: LeaderboardKind, m: RateMinimums): string | null {
  if (kind === 'strikeRate') return `At least ${m.ballsFaced} balls faced.`;
  if (kind === 'economy') return `At least ${m.ballsBowled} balls bowled.`;
  return null;
}

const one = (n: number) => n.toFixed(1);

/** A player's tournament figures, one line each for what they did. */
export function figureLines(p: PlayerStats, ballsPerOver: number): string[] {
  const lines: string[] = [];
  const bat = p.batting;
  if (bat.innings > 0) {
    const average = battingAverage(bat);
    const rate = strikeRate(bat);
    const best = bat.highest ? `${bat.highest.runs}${bat.highest.notOut ? '*' : ''}` : '–';
    lines.push(
      [
        `Batting: ${bat.runs} runs in ${bat.innings} ${bat.innings === 1 ? 'innings' : 'innings'}`,
        `best ${best}`,
        `average ${average === null ? '–' : one(average)}`,
        `strike rate ${rate === null ? '–' : one(rate)}`,
        `${bat.fours} ${bat.fours === 1 ? 'four' : 'fours'}, ${bat.sixes} ${bat.sixes === 1 ? 'six' : 'sixes'}`,
        ...(bat.fifties + bat.hundreds > 0 ? [`50s ${bat.fifties}, 100s ${bat.hundreds}`] : []),
      ].join(' · '),
    );
  }
  const bowl = p.bowling;
  if (bowl.innings > 0) {
    const econ = economy(bowl, ballsPerOver);
    const best = bowl.best ? `${bowl.best.wickets}/${bowl.best.runs}` : '–';
    lines.push(
      [
        `Bowling: ${bowl.wickets} ${bowl.wickets === 1 ? 'wicket' : 'wickets'} for ${bowl.runs}`,
        `${formatOvers(bowl.legalBalls, ballsPerOver)} overs`,
        `best ${best}`,
        `economy ${econ === null ? '–' : econ.toFixed(2)}`,
        `${bowl.dotBalls} ${bowl.dotBalls === 1 ? 'dot ball' : 'dot balls'}`,
        ...(bowl.maidens > 0
          ? [`${bowl.maidens} ${bowl.maidens === 1 ? 'maiden' : 'maidens'}`]
          : []),
      ].join(' · '),
    );
  }
  const f = p.fielding;
  if (f.catches + f.runOuts + f.stumpings > 0) {
    lines.push(
      `Fielding: ${[
        [f.catches, 'catch', 'catches'],
        [f.runOuts, 'run out', 'run outs'],
        [f.stumpings, 'stumping', 'stumpings'],
      ]
        .filter(([n]) => (n as number) > 0)
        .map(([n, single, many]) => `${n} ${n === 1 ? single : many}`)
        .join(', ')}`,
    );
  }
  lines.push(
    `Impact: ${Math.round(p.impact)} in ${p.matches} ${p.matches === 1 ? 'match' : 'matches'}`,
  );
  return lines;
}

/** The records, as label and text, leaving out the ones nobody has set yet. */
export function recordLines(
  r: TournamentRecords,
  playerName: (id: string) => string,
  teamName: (id: string) => string,
  ballsPerOver: number,
): { label: string; text: string }[] {
  const lines: { label: string; text: string }[] = [];
  const add = (label: string, text: string | null) => {
    if (text) lines.push({ label, text });
  };
  const total = (t: TournamentRecords['highestTotal']) =>
    t &&
    `${teamName(t.teamId)} ${t.runs}/${t.wickets} (${formatOvers(t.legalBalls, ballsPerOver)} ov)`;
  add('Highest total', total(r.highestTotal));
  add('Lowest total', total(r.lowestTotal));
  add(
    'Biggest win',
    r.biggestWinByRuns &&
      `${teamName(r.biggestWinByRuns.teamId)} by ${r.biggestWinByRuns.runs} runs`,
  );
  const byWickets = r.biggestWinByWickets;
  add(
    'Biggest win chasing',
    byWickets &&
      `${teamName(byWickets.teamId)} by ${byWickets.wickets} ${byWickets.wickets === 1 ? 'wicket' : 'wickets'}` +
        (byWickets.ballsRemaining ? ` with ${byWickets.ballsRemaining} balls left` : ''),
  );
  const top = r.highestScore;
  add(
    'Highest score',
    top && `${playerName(top.playerId)} ${top.runs}${top.notOut ? '*' : ''} (${top.balls} balls)`,
  );
  add(
    'Best bowling',
    r.bestBowling &&
      `${playerName(r.bestBowling.playerId)} ${r.bestBowling.wickets}/${r.bestBowling.runs}`,
  );
  const stand = r.highestPartnership;
  add(
    'Highest partnership',
    stand &&
      `${stand.runs} runs (${stand.balls} balls), ${playerName(stand.batters[0])} and ${playerName(stand.batters[1])}`,
  );
  add(
    'Fastest fifty',
    r.fastestFifty && `${playerName(r.fastestFifty.playerId)}, ${r.fastestFifty.balls} balls`,
  );
  add(
    'Most sixes in an innings',
    r.mostSixesInInnings &&
      `${playerName(r.mostSixesInInnings.playerId)}, ${r.mostSixesInInnings.sixes}`,
  );
  return lines;
}

/** An award as saved by the organizer (a `tournament_awards` row). */
export type SavedAward = {
  award: string;
  title: string;
  player_id: string | null;
  suggested_player_id: string | null;
  note: string | null;
  sort_order: number;
};

export type AwardRow = {
  award: string;
  title: string;
  /** The app's suggestion (the app's awards only). */
  suggestion: AwardSuggestion | null;
  /** The organizer's pick, if made. */
  saved: SavedAward | null;
  custom: boolean;
};

/** The app's awards first, in their order, then the organizer's own in the order added. */
export function awardRows(
  suggestions: Record<AwardKey, AwardSuggestion | null> | null,
  saved: readonly SavedAward[],
): AwardRow[] {
  const builtIn = AWARD_KEYS.map((key): AwardRow => ({
    award: key,
    title: AWARD_TITLES[key],
    suggestion: suggestions?.[key] ?? null,
    saved: saved.find((s) => s.award === key) ?? null,
    custom: false,
  }));
  const custom = saved
    .filter((s) => s.award.startsWith('custom-'))
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s): AwardRow => ({
      award: s.award,
      title: s.title,
      suggestion: null,
      saved: s,
      custom: true,
    }));
  return [...builtIn, ...custom];
}

/** A key for the organizer's own award, from its title: "Emerging player" → custom-emerging-player. */
export function customAwardKey(title: string, taken: readonly string[]): string {
  const base = `custom-${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'award'
  }`;
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
  return key;
}

/** What the suggestion rests on: "66 runs", "Economy 6.25 an over". */
export function suggestionText(award: AwardKey, value: number): string {
  const kind: Record<AwardKey, LeaderboardKind> = {
    mvp: 'impact',
    bestBatter: 'runs',
    bestBowler: 'wickets',
    bestFielder: 'dismissals',
    bestStrikeRate: 'strikeRate',
    bestEconomy: 'economy',
    mostSixes: 'sixes',
  };
  const k = kind[award];
  if (k === 'economy') return `economy ${boardValue(k, value)}`;
  if (k === 'strikeRate') return `strike rate ${boardValue(k, value)}`;
  return `${boardValue(k, value)} ${boardUnit(k, value)}`;
}

/** "Meg Lanning (Delhi)", or "A (X) and B (Y)" for a shared award. */
export function winnersText(
  playerIds: readonly string[],
  playerName: (id: string) => string,
  teamOf: (id: string) => string | null,
): string {
  return playerIds
    .map((id) => {
      const team = teamOf(id);
      return team ? `${playerName(id)} (${team})` : playerName(id);
    })
    .join(' and ');
}

/** What the share card shows: the confirmed awards, then the most runs and most wickets. */
export function cardData({
  name,
  details,
  champion,
  awards,
  players,
  playerName,
  teamOf,
}: {
  name: string;
  details: string | null;
  champion: string | null;
  awards: readonly AwardRow[];
  players: readonly PlayerStats[];
  playerName: (id: string) => string;
  teamOf: (id: string) => string | null;
}): TournamentCardData {
  const confirmed = awards.flatMap((row) =>
    row.saved?.player_id
      ? [{ title: row.saved.title, winner: winnersText([row.saved.player_id], playerName, teamOf) }]
      : [],
  );
  const leaders = (['runs', 'wickets'] as const).flatMap((kind) => {
    const top = leaderboard(players, kind, { limit: 1 }).filter((row) => row.rank === 1);
    if (top.length === 0) return [];
    const value = top[0]!.value;
    return [
      {
        title: kind === 'runs' ? 'Most runs' : 'Most wickets',
        winner: `${winnersText(
          top.map((row) => row.playerId),
          playerName,
          teamOf,
        )} · ${value} ${boardUnit(kind, value)}`,
      },
    ];
  });
  return { name, details, champion, awards: confirmed, leaders };
}
