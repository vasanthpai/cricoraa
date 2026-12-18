import { useState } from 'react';
import { Link } from 'react-router';
import { PAGE } from '../../components/page';
import { env } from '../../lib/env';
import { formatOf } from '../../lib/telemetry';
import { isRefused, useAdminOverview } from './api';
import { MatchesPerDay } from './MatchesPerDay';
import { changeText, count, FIGURES, matchesText, PERIODS, type AdminOverview } from './overview';

/** The admin panel (#75). Loaded only when opened; the database checks who is asking. */
export default function AdminPage() {
  const [days, setDays] = useState<number>(7);
  const overview = useAdminOverview(days);
  const period = PERIODS.find((p) => p.days === days)!;

  if (isRefused(overview.error)) {
    return (
      <main className={PAGE}>
        <p>This page is only for the people who run Cricoraa.</p>
        <Link to="/" className="text-brand font-semibold">
          Back home
        </Link>
      </main>
    );
  }

  return (
    <main className={PAGE}>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Admin: overview</h1>
          <p className="text-ink-muted text-sm">
            {env.appEnv === 'production' ? 'Real users' : `Test data (${env.appEnv})`} · days in
            India
          </p>
        </div>
        <div role="group" aria-label="Period" className="flex gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              aria-pressed={p.days === days}
              onClick={() => setDays(p.days)}
              className={`rounded-button border px-4 py-2 text-sm font-semibold ${
                p.days === days ? 'bg-brand text-brand-ink border-brand' : 'bg-surface border-line'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {overview.isPending && <p className="text-ink-muted">Counting…</p>}
      {overview.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t load the figures. Check your connection.
        </p>
      )}
      {overview.data && <Figures overview={overview.data} before={period.before} />}
    </main>
  );
}

function Figures({ overview, before }: { overview: AdminOverview; before: string }) {
  return (
    <>
      <section aria-label="Figures" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {FIGURES.map(({ key, label }) => {
          const figure = overview.figures[key];
          return (
            <div
              key={key}
              className="bg-surface border-line rounded-card flex flex-col gap-1 border px-4 py-3"
            >
              <span className="text-ink-muted text-sm">{label}</span>
              <span className="font-score text-2xl font-semibold">{count(figure.now)}</span>
              <span className="text-ink-muted text-xs">
                {changeText(figure.now, figure.before, before)}
              </span>
            </div>
          );
        })}
      </section>
      <p className="text-ink-muted text-sm">
        Right now: {matchesText(overview.matchesLive)} and {count(overview.tournamentsLive)}{' '}
        {overview.tournamentsLive === 1 ? 'tournament' : 'tournaments'} marked live.
      </p>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
        <MatchesPerDay perDay={overview.perDay} />
        <section aria-label="Formats" className="flex flex-col gap-2">
          <h2 className="font-semibold">Formats used most</h2>
          {overview.formats.length === 0 ? (
            <p className="text-ink-muted">No matches started in this period.</p>
          ) : (
            <ol className="bg-surface border-line rounded-card divide-line divide-y border">
              {overview.formats.map((f) => (
                <li
                  key={`${f.overs}-${f.players}`}
                  className="flex justify-between gap-3 px-4 py-2.5"
                >
                  <span>{formatOf({ oversPerInnings: f.overs, playersPerSide: f.players })}</span>
                  <span className="font-score tabular-nums">{count(f.matches)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
