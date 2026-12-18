export type FigureKey =
  | 'matchesStarted'
  | 'matchesFinished'
  | 'balls'
  | 'activeScorers'
  | 'newAccounts'
  | 'newTournaments';

/** What `admin_overview` returns. Counts only. */
export type AdminOverview = {
  figures: Record<FigureKey, { now: number; before: number }>;
  tournamentsLive: number;
  matchesLive: number;
  /** The last 30 days, oldest first; `day` is YYYY-MM-DD in India. */
  perDay: { day: string; matches: number }[];
  /** `overs` is null for unlimited overs. */
  formats: { overs: number | null; players: number; matches: number }[];
};

export const PERIODS = [
  { days: 1, label: 'Today', before: 'yesterday by this time' },
  { days: 7, label: '7 days', before: 'the 7 days before' },
  { days: 30, label: '30 days', before: 'the 30 days before' },
] as const;

export const FIGURES: { key: FigureKey; label: string }[] = [
  { key: 'matchesStarted', label: 'Matches started' },
  { key: 'matchesFinished', label: 'Matches finished' },
  { key: 'balls', label: 'Balls scored' },
  { key: 'activeScorers', label: 'Active scorers' },
  { key: 'newAccounts', label: 'New accounts' },
  { key: 'newTournaments', label: 'New tournaments' },
];

export const count = (n: number) => n.toLocaleString('en-IN');

/** "3 more than the 7 days before". */
export function changeText(now: number, before: number, period: string): string {
  if (now === before) return `Same as ${period}`;
  const by = count(Math.abs(now - before));
  return `${by} ${now > before ? 'more' : 'fewer'} than ${period}`;
}

/** The top of the chart: the next round number (1, 2, 5, 10, 20, 50…) that fits every bar. */
export function chartTop(values: readonly number[]): number {
  const highest = Math.max(1, ...values);
  const unit = 10 ** Math.floor(Math.log10(highest));
  return [1, 2, 5, 10].map((step) => step * unit).find((top) => top >= highest)!;
}

/** "12 Dec" from the database's date, whatever the computer's own time zone. */
export const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

export const matchesText = (n: number) => `${count(n)} ${n === 1 ? 'match' : 'matches'}`;
