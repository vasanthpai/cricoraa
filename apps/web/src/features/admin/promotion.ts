import { count, matchesText } from './overview';

/** What `admin_highlights` returns: finished public matches only. */
export type AdminHighlights = {
  /** First day of this month in India (YYYY-MM-DD); null for all time. */
  from: string | null;
  matches: number;
  balls: number;
  runs: number;
  wickets: number;
  sixes: number;
  highestTotal: (Fixture & { runs: number; wickets: number }) | null;
  highestScore: (Fixture & { player: string; runs: number; balls: number; notOut: boolean }) | null;
  bestBowling: (Fixture & { player: string; wickets: number; runs: number }) | null;
  busiest: { name: string; slug: string; matches: number }[];
};
type Fixture = { matchId: string; team: string; against: string };

export type Highlight = {
  label: string;
  figure: string;
  /** Who did it. Goes into a post only when they agreed. */
  who: string;
  /** The public page that shows it. */
  link: string;
};

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

export function highlights(h: AdminHighlights): Highlight[] {
  const { highestTotal: total, highestScore: score, bestBowling: bowling } = h;
  const top = h.busiest[0];
  return [
    total && {
      label: 'Highest total',
      figure: `${total.runs}/${total.wickets}`,
      who: `${total.team}, against ${total.against}`,
      link: `/m/${total.matchId}`,
    },
    score && {
      label: 'Highest score',
      figure: `${score.runs}${score.notOut ? '*' : ''} off ${plural(score.balls, 'ball', 'balls')}`,
      who: `${score.player}, ${score.team} against ${score.against}`,
      link: `/m/${score.matchId}`,
    },
    bowling && {
      label: 'Best bowling',
      figure: `${bowling.wickets}/${bowling.runs}`,
      who: `${bowling.player}, ${bowling.team} against ${bowling.against}`,
      link: `/m/${bowling.matchId}`,
    },
    top && {
      label: 'Busiest tournament',
      figure: matchesText(top.matches),
      who: top.name,
      link: `/t/${top.slug}`,
    },
  ].filter((line) => line !== null && line !== undefined);
}

export const totals = (h: AdminHighlights): string[] => [
  matchesText(h.matches),
  plural(h.balls, 'ball', 'balls'),
  plural(h.runs, 'run', 'runs'),
  plural(h.sixes, 'six', 'sixes'),
  plural(h.wickets, 'wicket', 'wickets'),
];

/** Ready to paste. Names only when asked for: people should agree before we post about them. */
export function postText(h: AdminHighlights, site: string, withNames: boolean): string {
  const when = h.from
    ? ` in ${new Date(`${h.from}T00:00:00Z`).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })}`
    : ' so far';
  return [
    `Cricket on Cricoraa${when}`,
    '',
    totals(h).join(' · '),
    ...highlights(h).map(
      ({ label, figure, who }) => `${label}: ${figure}${withNames ? ` (${who})` : ''}`,
    ),
    '',
    site,
  ].join('\n');
}

/**
 * The same figures as a blog post to start from (Admin → Blog), with links to the pages and a
 * live leaderboard for the period. Names only when asked for, as in `postText`.
 */
export function postMarkdown(h: AdminHighlights, withNames: boolean): string {
  const month = h.from?.slice(0, 7);
  const when = month
    ? ` in ${new Date(`${h.from}T00:00:00Z`).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })}`
    : ' so far';
  return [
    `## Cricket on Cricoraa${when}`,
    '',
    totals(h).join(' · '),
    '',
    ...highlights(h).map(
      ({ label, figure, who, link }) =>
        `- **${label}:** ${figure}${withNames ? ` (${who})` : ''}, [see the page](${link})`,
    ),
    '',
    '```stats',
    'leaderboard: runs',
    `period: ${month ?? 'all'}`,
    'limit: 5',
    '```',
    '',
  ].join('\n');
}
