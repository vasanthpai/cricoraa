import { Link } from 'react-router';
import { useAdminHealth, useNewErrors } from './api';
import { agoText, errorsLine, healthLines } from './health';
import { LevelBadge } from './LevelBadge';

const ELSEWHERE = [
  { href: 'https://sentry.io', label: 'Sentry (errors)' },
  { href: 'https://eu.posthog.com', label: 'PostHog (usage)' },
  { href: 'https://supabase.com/dashboard', label: 'Supabase (database)' },
];

/** Is anything broken right now? Refreshes every minute. */
export function HealthTab() {
  const health = useAdminHealth();
  const errors = useNewErrors();
  if (health.isPending) return <p className="text-ink-muted">Checking…</p>;
  if (!health.data) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t run the checks. Check your connection.
      </p>
    );
  }
  const now = health.dataUpdatedAt;
  const lines = healthLines(health.data, now);
  if (!errors.isPending) lines.push(errorsLine(errors.isError ? null : errors.data));
  return (
    <>
      {health.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t refresh. These checks are from{' '}
          {new Date(now).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.
        </p>
      )}
      <ul aria-label="Checks" className="grid gap-3 lg:grid-cols-2 lg:items-start">
        {lines.map((line) => (
          <li
            key={line.title}
            className={`bg-surface border-line rounded-card flex flex-col gap-2 border border-l-4 px-4 py-3 ${
              line.level === 'bad'
                ? 'border-l-wicket'
                : line.level === 'watch'
                  ? 'border-l-extra'
                  : 'border-l-boundary'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-semibold">{line.title}</h2>
              <LevelBadge level={line.level} />
            </div>
            <p>{line.summary}</p>
            {line.advice && <p className="text-ink-muted text-sm">{line.advice}</p>}
            {line.matches && line.matches.length > 0 && (
              <ul className="divide-line border-line divide-y border-t">
                {line.matches.map((match) => (
                  <li
                    key={`${match.matchId}-${match.text}`}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span>{match.text}</span>
                    <Link
                      to={`/admin/matches?match=${match.matchId}`}
                      className="text-brand shrink-0 font-semibold"
                    >
                      Open match
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {line.matches && line.matches.length >= 10 && (
              <p className="text-ink-muted text-sm">The newest 10.</p>
            )}
          </li>
        ))}
      </ul>
      <div className="text-ink-muted flex flex-col gap-1 text-sm">
        <p>
          Checked {agoText(health.data.checkedAt, now)} · app {__APP_RELEASE__} · last database
          change {health.data.migration ?? 'unknown'}
        </p>
        <p>
          More in{' '}
          {ELSEWHERE.map(({ href, label }, i) => (
            <span key={href}>
              {i > 0 && ', '}
              <a href={href} target="_blank" rel="noreferrer" className="text-brand font-semibold">
                {label}
              </a>
            </span>
          ))}
          . If the whole site is down, this page is down too.
        </p>
      </div>
    </>
  );
}
