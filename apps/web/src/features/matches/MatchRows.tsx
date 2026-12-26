import { Link } from 'react-router';
import { resultText } from '../scoring/result-text';
import { scoreText, teamName, type MatchListRow } from './list-api';

const STATUS: Record<string, string> = {
  scheduled: 'Not started',
  live: 'Live',
  completed: 'Finished',
  abandoned: 'Abandoned',
};
const STATUS_TONE: Record<string, string> = {
  live: 'border-wicket text-wicket border',
  completed: 'bg-brand text-brand-ink',
};

/** "21 Dec", or "21 Dec, 4:30 pm" for a fixture that hasn't started. */
export function whenText(row: MatchListRow): string {
  const date = new Date(row.playedAt);
  const day = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (row.status !== 'scheduled') return day;
  return `${day}, ${date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}

/** The line under the teams: the result, or what is happening, and the tournament. */
export function summaryText(row: MatchListRow): string {
  const roster = { home: { name: row.home.name }, away: { name: row.away.name } };
  const what =
    row.status === 'completed'
      ? resultText(row.result, roster)
      : row.status === 'abandoned'
        ? 'Abandoned'
        : row.status === 'live'
          ? row.overs === null
            ? 'In progress'
            : `${row.overs} overs a side`
          : row.overs === null
            ? 'Not started'
            : `${row.overs} overs a side`;
  return row.tournament ? `${what} · ${row.tournament.name}` : what;
}

/**
 * A list of matches. Visitors go to the public live page; the user's own matches to the match
 * page, where the scorer and organizer tools are.
 */
export function MatchRows({
  rows,
  hrefOf = (row) => `/m/${row.id}`,
}: {
  rows: MatchListRow[];
  hrefOf?: (row: MatchListRow) => string;
}) {
  return (
    <ul className="bg-surface border-line rounded-card divide-line divide-y border">
      {rows.map((row) => (
        <li key={row.id}>
          <Link to={hrefOf(row)} className="flex items-center gap-4 px-4 py-3">
            <span className="text-ink-muted font-display w-16 shrink-0 text-sm font-bold uppercase">
              {whenText(row)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap gap-x-3 font-semibold">
                <Side name={teamName(row.home)} score={scoreText(row, 'home')} />
                <span className="text-ink-muted">v</span>
                <Side name={teamName(row.away)} score={scoreText(row, 'away')} />
              </span>
              <span className="text-ink-muted truncate text-sm">{summaryText(row)}</span>
            </span>
            <span
              className={`font-display shrink-0 px-2 py-0.5 text-xs font-bold tracking-wider uppercase ${
                STATUS_TONE[row.status] ?? 'bg-surface-muted text-ink-muted'
              }`}
            >
              {STATUS[row.status] ?? row.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Side({ name, score }: { name: string; score: string | null }) {
  return (
    <span>
      {name}
      {score && <span className="font-score text-ink-muted ml-1.5 font-normal">{score}</span>}
    </span>
  );
}
