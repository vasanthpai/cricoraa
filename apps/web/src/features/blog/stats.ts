import type { StatsQuery } from './markdown';

/** What `blog_stat` answers (supabase/migrations/20270102000000_blog.sql). */
export type StatsAnswer = { value: number } | { rows: StatsRow[] };

export type StatsRow = {
  matchId?: string;
  player?: string | null;
  playerId?: string | null;
  team: string;
  against?: string;
  matches?: number;
  value?: number;
  runs?: number;
  balls?: number;
  notOut?: boolean;
  wickets?: number;
  target?: number;
};

const WHAT_LABEL: Record<string, string> = {
  runs: 'Most runs',
  wickets: 'Most wickets',
  sixes: 'Most sixes',
  fours: 'Most fours',
  highestScores: 'Highest scores',
  bestBowling: 'Best bowling',
  highestTotals: 'Highest totals',
  biggestChases: 'Biggest chases',
  matches: 'Matches played',
  balls: 'Balls bowled',
};

const STAT_LABEL: Record<string, string> = {
  matches: 'matches played',
  runs: 'runs scored',
  wickets: 'wickets taken',
  sixes: 'sixes hit',
  fours: 'fours hit',
  balls: 'balls bowled',
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function periodText(period: string | undefined): string | null {
  if (!period || period === 'all') return null;
  const [year, month] = period.split('-');
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year!;
}

/** The block's heading, from the writer's title or what it shows. */
export function statsTitle(query: StatsQuery): string {
  if (query.title) return query.title;
  const base = query.kind === 'stat' ? STAT_LABEL[query.what]! : WHAT_LABEL[query.what]!;
  const parts = [query.kind === 'stat' ? base[0]!.toUpperCase() + base.slice(1) : base];
  if (query.format) parts.push(`in ${query.format}-over matches`);
  const period = periodText(query.period);
  if (period) parts.push(period);
  return parts.join(' · ').replace(' · in ', ' in ');
}

/** Under-18s may be among players without an account, so they show by their team. */
export const playerName = (row: StatsRow) => row.player ?? `A ${row.team} player`;

const UNIT: Record<string, [string, string]> = {
  runs: ['run', 'runs'],
  wickets: ['wicket', 'wickets'],
  sixes: ['six', 'sixes'],
  fours: ['four', 'fours'],
};

/** One row as words: who (or which team), the figure, and the match it came from. */
export function rowText(
  query: StatsQuery,
  row: StatsRow,
): { who: string; figure: string; detail: string } {
  switch (query.what) {
    case 'highestScores':
      return {
        who: playerName(row),
        figure: `${row.runs}${row.notOut ? '*' : ''} (${row.balls})`,
        detail: `${row.team} v ${row.against}`,
      };
    case 'bestBowling':
      return {
        who: playerName(row),
        figure: `${row.wickets}/${row.runs}`,
        detail: `${row.team} v ${row.against}`,
      };
    case 'highestTotals':
      return {
        who: row.team,
        figure: `${row.runs}/${row.wickets}`,
        detail: `v ${row.against}, ${row.balls} balls`,
      };
    case 'biggestChases':
      return {
        who: row.team,
        figure: `${row.target}`,
        detail: `v ${row.against}: ${row.runs}/${row.wickets} in ${row.balls} balls`,
      };
    default: {
      const [one, many] = UNIT[query.what] ?? ['', ''];
      const matches = row.matches ?? 0;
      return {
        who: playerName(row),
        figure: `${row.value} ${row.value === 1 ? one : many}`,
        detail: `${row.team}, ${matches} ${matches === 1 ? 'match' : 'matches'}`,
      };
    }
  }
}

/** The text a stats block shows, as written into a post. */
export function statsSource(query: StatsQuery): string {
  const lines = [`${query.kind}: ${query.what}`];
  if (query.title) lines.push(`title: ${query.title}`);
  if (query.tournament) lines.push(`tournament: ${query.tournament}`);
  if (query.format) lines.push(`format: ${query.format}`);
  if (query.period) lines.push(`period: ${query.period}`);
  if (query.limit) lines.push(`limit: ${query.limit}`);
  return ['```stats', ...lines, '```'].join('\n');
}

/** The block as the database expects it: the title is ours alone. */
export function statsRequest(query: StatsQuery): Omit<StatsQuery, 'title'> {
  const { title: _title, ...request } = query;
  return request;
}
