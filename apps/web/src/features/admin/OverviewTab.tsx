import { useState } from 'react';
import { Link } from 'react-router';
import { formatOf } from '../../lib/telemetry';
import { useAdminHealth, useAdminOverview } from './api';
import { healthLines } from './health';
import { MatchesPerDay } from './MatchesPerDay';
import { changeText, count, FIGURES, matchesText, PERIODS, type AdminOverview } from './overview';

/** Is it growing? Counts only. */
export function OverviewTab() {
  const [days, setDays] = useState<number>(7);
  const overview = useAdminOverview(days);
  const period = PERIODS.find((p) => p.days === days)!;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Period" className="border-line flex border-2">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              aria-pressed={p.days === days}
              onClick={() => setDays(p.days)}
              className={`px-4 py-2 text-sm font-bold ${
                p.days === days ? 'bg-brand text-brand-ink' : 'bg-surface text-ink-muted'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-ink-muted text-sm">Days in India</p>
      </div>
      {overview.isPending && <p className="text-ink-muted">Counting…</p>}
      {overview.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t load the figures. Check your connection.
        </p>
      )}
      {overview.data && <Figures overview={overview.data} before={period.before} />}
      <NeedsALook />
    </>
  );
}

function Figures({ overview, before }: { overview: AdminOverview; before: string }) {
  const mostUsed = Math.max(1, ...overview.formats.map((f) => f.matches));
  return (
    <>
      <section aria-label="Figures" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {FIGURES.map(({ key, label }) => {
          const figure = overview.figures[key];
          return (
            <div
              key={key}
              className="bg-surface border-line border-l-brand rounded-card flex flex-col gap-1 border border-l-4 px-4 py-3"
            >
              <span className="font-score text-3xl font-bold">{count(figure.now)}</span>
              <span className="text-ink-muted text-xs font-bold tracking-wider uppercase">
                {label}
              </span>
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
          <h2 className="text-lg font-bold">Formats used most</h2>
          {overview.formats.length === 0 ? (
            <p className="text-ink-muted">No matches started in this period.</p>
          ) : (
            <ol className="bg-surface border-line rounded-card divide-line divide-y border">
              {overview.formats.map((f) => (
                <li key={`${f.overs}-${f.players}`} className="flex flex-col gap-1.5 px-4 py-2.5">
                  <span className="flex justify-between gap-3">
                    <span className="font-semibold">
                      {formatOf({ oversPerInnings: f.overs, playersPerSide: f.players })}
                    </span>
                    <span className="font-score tabular-nums">{count(f.matches)}</span>
                  </span>
                  {/* Against the most used format, so the leader fills the row. */}
                  <span aria-hidden="true" className="bg-surface-muted block h-2">
                    <span
                      className="bg-brand block h-full"
                      style={{ width: `${(f.matches / mostUsed) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

/** The checks that are not fine, with their matches: what to deal with first. */
function NeedsALook() {
  const health = useAdminHealth();
  if (!health.data) return null;
  const open = healthLines(health.data, health.dataUpdatedAt).filter(
    (line) => line.level === 'watch' || line.level === 'bad',
  );
  return (
    <section aria-label="Needs a look" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Needs a look</h2>
      {open.length === 0 ? (
        <p className="text-ink-muted">Nothing right now. Every check is fine.</p>
      ) : (
        <ul className="bg-surface border-line rounded-card divide-line divide-y border">
          {open.map((line) => (
            <li key={line.title} className="flex items-center gap-3 px-4 py-3">
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-full ${line.level === 'bad' ? 'bg-wicket' : 'bg-extra'}`}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">
                  {line.level === 'bad' ? 'Problem: ' : ''}
                  {line.title}
                </span>
                <span className="text-ink-muted text-sm">{line.summary}</span>
              </span>
              <Link
                to={
                  line.matches?.length === 1
                    ? `/admin/matches?match=${line.matches[0]!.matchId}`
                    : '/admin/health'
                }
                className="text-brand font-display shrink-0 font-bold tracking-wide uppercase"
              >
                Open
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
