/**
 * The admin lists of every match and tournament (plans/lists-squads-and-speed.md, PR 4).
 * Page numbers, not "Load more": the admin works at a computer and jumps around.
 */

export type MatchStatus = 'scheduled' | 'live' | 'completed' | 'abandoned';
export type TournamentStatus = 'draft' | 'live' | 'completed';
export type MatchProblem = 'refused' | 'lock' | 'help' | 'hidden';

/** One page of `admin_list_matches` or `admin_list_tournaments`. */
export type AdminList<Row> = { total: number; pageSize: number; rows: Row[] };

/** A private match has no teams unless its people asked for help (ADR 0021). */
export type AdminMatchRow = {
  matchId: string;
  status: MatchStatus;
  visibility: 'public' | 'private';
  playedAt: string;
  teams: [string, string] | null;
  /** Null when there is none, or it is private. */
  tournament: string | null;
  events: number;
  lastBallAt: string | null;
  /** A phone holds the match: still scoring, or quiet for 10 minutes. */
  lock: 'active' | 'idle' | null;
  help: boolean;
  refused: boolean;
  hidden: boolean;
};

/** A private tournament has no name, link or organizer here. */
export type AdminTournamentRow = {
  tournamentId: string;
  status: TournamentStatus;
  visibility: 'public' | 'private';
  createdAt: string;
  startsOn: string | null;
  endsOn: string | null;
  name: string | null;
  slug: string | null;
  organizer: string | null;
  teams: number;
  matches: number;
  finished: number;
  hidden: boolean;
};

export type MatchListFilters = {
  status: MatchStatus | null;
  problem: MatchProblem | null;
  search: string;
  page: number;
};
export type TournamentListFilters = Omit<MatchListFilters, 'status' | 'problem'> & {
  status: TournamentStatus | null;
};

export const MATCH_STATUSES: [MatchStatus, string][] = [
  ['scheduled', 'Not started'],
  ['live', 'Live'],
  ['completed', 'Finished'],
  ['abandoned', 'Abandoned'],
];
export const MATCH_PROBLEMS: [MatchProblem, string][] = [
  ['refused', 'Refused balls'],
  ['lock', 'A phone holds it'],
  ['help', 'Asked for help'],
  ['hidden', 'Hidden'],
];
export const TOURNAMENT_STATUSES: [TournamentStatus, string][] = [
  ['draft', 'Setting up'],
  ['live', 'Under way'],
  ['completed', 'Finished'],
];

const pick = <T extends string>(choices: [T, string][], value: string | null): T | null =>
  choices.find(([choice]) => choice === value)?.[0] ?? null;

const pageIn = (params: URLSearchParams) => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

/** The filters in the address, so a list can be shared, reloaded and come back to. */
export function matchFiltersFrom(params: URLSearchParams): MatchListFilters {
  return {
    status: pick(MATCH_STATUSES, params.get('status')),
    problem: pick(MATCH_PROBLEMS, params.get('problem')),
    search: params.get('q')?.trim() ?? '',
    page: pageIn(params),
  };
}

export function tournamentFiltersFrom(params: URLSearchParams): TournamentListFilters {
  return {
    status: pick(TOURNAMENT_STATUSES, params.get('status')),
    search: params.get('q')?.trim() ?? '',
    page: pageIn(params),
  };
}

export const label = <T extends string>(choices: [T, string][], value: T) =>
  choices.find(([choice]) => choice === value)?.[1] ?? value;

/** What needs a look, in words: never colour alone. */
export function matchNotes(row: AdminMatchRow): string[] {
  return [
    row.help && 'Asked for help',
    row.refused && 'Refused ball',
    row.lock === 'active' && 'Phone scoring',
    row.lock === 'idle' && 'Phone quiet',
    row.hidden && 'Hidden',
  ].filter((note): note is string => note !== false);
}

export const pageCount = (list: AdminList<unknown>) =>
  Math.max(1, Math.ceil(list.total / list.pageSize));

/** "Showing 26–50 of 120". */
export function showingText(
  list: AdminList<unknown>,
  page: number,
  [one, many]: [string, string],
): string {
  if (list.total === 0) return `No ${many}`;
  const first = (page - 1) * list.pageSize + 1;
  const last = Math.min(page * list.pageSize, list.total);
  return `Showing ${first}–${last} of ${list.total.toLocaleString('en-IN')} ${
    list.total === 1 ? one : many
  }`;
}

/**
 * The page numbers to show: the first, the last, and two either side of this one, with a gap
 * (null) where pages are left out. A gap never stands for a single page.
 */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const shown = new Set([1, pages]);
  for (let n = page - 2; n <= page + 2; n++) if (n >= 1 && n <= pages) shown.add(n);
  const sorted = [...shown].sort((a, b) => a - b);
  const result: (number | null)[] = [];
  sorted.forEach((n, i) => {
    const before = sorted[i - 1];
    if (before !== undefined && n - before === 2) result.push(n - 1);
    else if (before !== undefined && n - before > 2) result.push(null);
    result.push(n);
  });
  return result;
}

export const dateText = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
