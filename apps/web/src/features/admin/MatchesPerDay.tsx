import { useState } from 'react';
import { chartTop, count, dayText, matchesText, type AdminOverview } from './overview';

/** Matches started on each of the last 30 days. Point at or tap a day to read it. */
export function MatchesPerDay({ perDay }: { perDay: AdminOverview['perDay'] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = chartTop(perDay.map((d) => d.matches));
  const total = perDay.reduce((sum, d) => sum + d.matches, 0);
  const day = picked === null ? null : perDay[picked];

  return (
    <section aria-label="Matches per day" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Matches started per day</h2>
      <div className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
        <p className="text-ink-muted text-sm" aria-live="polite">
          {day
            ? `${dayText(day.day)}: ${matchesText(day.matches)}`
            : `${matchesText(total)} in 30 days`}
        </p>
        <div className="flex gap-2" aria-hidden="true">
          <div className="text-ink-muted flex h-40 flex-col justify-between text-right text-xs tabular-nums">
            <span className="-translate-y-1/2">{count(top)}</span>
            <span className="translate-y-1/2">0</span>
          </div>
          <div
            className="border-line flex h-40 flex-1 gap-0.5 border-t border-b"
            onPointerLeave={() => setPicked(null)}
          >
            {perDay.map((d, i) => (
              // The whole column reacts, not only the bar: empty days can be read too.
              <div
                key={d.day}
                onPointerEnter={() => setPicked(i)}
                onPointerDown={() => setPicked(i)}
                className={`flex flex-1 items-end justify-center ${picked === i ? 'bg-surface-muted' : ''}`}
              >
                <div
                  className="bg-brand w-full max-w-6 rounded-t-sm"
                  style={{ height: `${(d.matches / top) * 100}%` }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="text-ink-muted flex justify-between pl-6 text-xs" aria-hidden="true">
          <span>{perDay[0] && dayText(perDay[0].day)}</span>
          <span>Today</span>
        </div>
        <details className="text-sm">
          <summary className="text-brand cursor-pointer font-semibold">Show as a table</summary>
          <table className="mt-2 w-full">
            <thead>
              <tr className="text-ink-muted">
                <th className="py-1 text-left font-semibold">Day</th>
                <th className="py-1 text-right font-semibold">Matches</th>
              </tr>
            </thead>
            <tbody>
              {[...perDay].reverse().map((d) => (
                <tr key={d.day} className="border-line border-t">
                  <td className="py-1">{dayText(d.day)}</td>
                  <td className="py-1 text-right tabular-nums">{count(d.matches)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </section>
  );
}
