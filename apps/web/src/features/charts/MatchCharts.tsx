import type { TeamSide } from '@cricoraa/schema';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  manhattanSummary,
  neededRates,
  ordinal,
  rate,
  rateSummary,
  standsSummary,
  wormSummary,
  type InningsChart,
} from './charts';

/**
 * The Charts tab (#68): worm, Manhattan, run rate, partnerships and phases, in the layout of the
 * mockup's direction A. Each chart says what it shows in words and can be read as a table.
 */
export function MatchCharts({
  innings,
  ballsPerOver,
}: {
  innings: InningsChart[];
  ballsPerOver: number;
}) {
  if (innings.every((i) => i.overList.length === 0)) {
    return <p className="text-ink-muted">The charts start with the first ball.</p>;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Worm · the score over by over">
        <Worm innings={innings} bpo={ballsPerOver} />
      </Card>
      <Card title="Manhattan · runs in each over">
        <Manhattan innings={innings} />
      </Card>
      <Card title="Run rate and rate needed">
        <RunRate innings={innings} bpo={ballsPerOver} />
      </Card>
      <Card title="Partnerships">
        <Partnerships innings={innings} />
      </Card>
      {innings.some((i) => i.phases.length > 0) && (
        <div className="lg:col-span-2">
          <Card title="Phases">
            <Phases innings={innings} bpo={ballsPerOver} />
          </Card>
        </div>
      )}
    </div>
  );
}

const STROKE: Record<TeamSide, string> = { home: 'stroke-chart-home', away: 'stroke-chart-away' };
const FILL: Record<TeamSide, string> = { home: 'fill-chart-home', away: 'fill-chart-away' };
const BG: Record<TeamSide, string> = { home: 'bg-chart-home', away: 'bg-chart-away' };

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="bg-surface border-line rounded-card flex min-w-0 flex-col gap-3 border p-4"
    >
      <h2 className="font-display text-lg font-bold tracking-wide uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** The width the chart has, so it draws at its real size and its text stays readable. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

type LegendItem = { label: string; swatch: string };
type Table = { cols: string[]; rows: { over: number; cells: string[] }[] };

/** Legend, the over's numbers, the chart or its table, and the summary in words. */
function Frame({
  legend,
  readout,
  summary,
  table,
  children,
}: {
  legend: LegendItem[];
  readout: string | null;
  summary: string;
  table: Table;
  children: (width: number) => ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const [ref, width] = useWidth();
  return (
    <div ref={ref} className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
        {legend.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={item.swatch} />
            {item.label}
          </li>
        ))}
      </ul>
      {asTable ? (
        <div className="border-line max-h-72 overflow-auto rounded-lg border">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {table.cols.map((col) => (
                  <th
                    key={col}
                    scope="col"
                    className="bg-surface text-ink-muted border-line sticky top-0 border-b px-2 py-1.5 text-left font-semibold"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.over}>
                  <th
                    scope="row"
                    className="border-line border-b px-2 py-1.5 text-left font-semibold"
                  >
                    {row.over}
                  </th>
                  {row.cells.map((cell, i) => (
                    <td key={i} className="border-line border-b px-2 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p
            aria-live="polite"
            className={`min-h-5 text-sm font-semibold ${readout ? '' : 'text-ink-muted'}`}
          >
            {readout ?? 'Point at or tap an over for its numbers'}
          </p>
          {children(width)}
        </>
      )}
      <p className="text-sm">{summary}</p>
      <button
        type="button"
        onClick={() => setAsTable(!asTable)}
        className="text-brand min-h-11 self-start text-sm font-semibold"
      >
        {asTable ? 'Show the chart' : 'Show as a table'}
      </button>
    </div>
  );
}

const lineSwatch = (side: TeamSide) => `${BG[side]} inline-block h-[3px] w-4 rounded-sm`;
const boxSwatch = (side: TeamSide) => `${BG[side]} inline-block size-2.5 rounded-sm`;
const WICKET_SWATCH = 'bg-ink inline-block size-2 rounded-full';

/** A round step for the y axis, so the grid reads 0, 25, 50… */
function niceMax(max: number): { top: number; step: number } {
  const step = [1, 2, 4, 5, 10, 20, 25, 50, 100, 200, 250].find((s) => max / s <= 5) ?? 500;
  return { top: Math.max(step, Math.ceil(max / step) * step), step };
}

type Plot = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  per: number;
  x: (overs: number) => number;
  y: (value: number) => number;
  ticks: number[];
};

function plot(width: number, height: number, overs: number, max: number, padRight: number): Plot {
  const left = 30;
  const right = width - padRight;
  const top = 10;
  const bottom = height - 24;
  const { top: yTop, step } = niceMax(max);
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    per: (right - left) / overs,
    x: (o) => left + ((right - left) * o) / overs,
    y: (v) => bottom - ((bottom - top) * v) / yTop,
    ticks: Array.from({ length: Math.floor(yTop / step) + 1 }, (_, i) => i * step),
  };
}

/** Grid, axis labels and the areas that pick an over. */
function Axes({
  p,
  overs,
  centred,
  onPick,
  children,
  label,
}: {
  p: Plot;
  overs: number;
  /** Bars sit between over marks; lines end on them. */
  centred: boolean;
  onPick: (over: number | null) => void;
  children: ReactNode;
  label: string;
}) {
  const every = overs <= 6 ? 1 : overs <= 12 ? 2 : overs <= 25 ? 5 : 10;
  const marks = Array.from({ length: Math.floor(overs / every) }, (_, i) => (i + 1) * every);
  return (
    <svg
      width={p.width}
      height={p.height}
      role="img"
      aria-label={label}
      onMouseLeave={() => onPick(null)}
      className="block max-w-full font-sans"
    >
      {p.ticks.map((t) => (
        <g key={t}>
          <line x1={p.left} x2={p.right} y1={p.y(t)} y2={p.y(t)} className="stroke-line" />
          <text
            x={p.left - 6}
            y={p.y(t) + 4}
            textAnchor="end"
            fontSize="11"
            className="fill-ink-muted"
          >
            {t}
          </text>
        </g>
      ))}
      {marks.map((o) => (
        <text
          key={o}
          x={centred ? p.x(o - 0.5) : p.x(o)}
          y={p.height - 6}
          textAnchor="middle"
          fontSize="11"
          className="fill-ink-muted"
        >
          {o}
        </text>
      ))}
      {children}
      {Array.from({ length: overs }, (_, i) => (
        <rect
          key={i}
          x={p.x(i)}
          y={p.top}
          width={p.per}
          height={p.bottom - p.top}
          fillOpacity={0}
          className="fill-ink"
          onMouseEnter={() => onPick(i + 1)}
          onClick={() => onPick(i + 1)}
        />
      ))}
    </svg>
  );
}

const oversOf = (innings: InningsChart[], bpo: number) =>
  Math.max(1, ...innings.map((i) => Math.max(i.oversLimit ?? 0, Math.ceil(i.legalBalls / bpo))));

const scoreAfter = (inn: InningsChart, over: number) => {
  const o = inn.overList.find((p) => p.over === over);
  return o ? `${o.total}/${o.totalWickets}` : '–';
};

function Worm({ innings, bpo }: { innings: InningsChart[]; bpo: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const overs = oversOf(innings, bpo);
  const max = Math.max(10, ...innings.map((i) => i.runs));
  return (
    <Frame
      legend={[
        ...innings.map((i) => ({
          label: `${i.team} ${i.runs}/${i.wickets}`,
          swatch: lineSwatch(i.battingSide),
        })),
        { label: 'Wicket', swatch: WICKET_SWATCH },
      ]}
      readout={
        sel === null
          ? null
          : `After over ${sel} · ${innings.map((i) => `${i.team} ${scoreAfter(i, sel)}`).join(' · ')}`
      }
      summary={wormSummary(innings)}
      table={{
        cols: ['After over', ...innings.map((i) => i.team)],
        rows: Array.from({ length: overs }, (_, k) => ({
          over: k + 1,
          cells: innings.map((i) => scoreAfter(i, k + 1)),
        })).filter((row) => row.cells.some((c) => c !== '–')),
      }}
    >
      {(width) => {
        const p = plot(width, 190, overs, max, 56);
        // Team names at the ends, kept 14px apart so they never overlap.
        const ends = innings
          .map((i) => ({ i, y: p.y(i.runs) + 4 }))
          .sort((a, b) => a.y - b.y)
          .reduce<{ i: InningsChart; y: number }[]>((acc, e) => {
            const prev = acc.at(-1);
            return [...acc, { ...e, y: prev && e.y - prev.y < 14 ? prev.y + 14 : e.y }];
          }, []);
        return (
          <Axes p={p} overs={overs} centred={false} onPick={setSel} label={wormSummary(innings)}>
            {sel !== null && (
              <line
                x1={p.x(sel)}
                x2={p.x(sel)}
                y1={p.top}
                y2={p.bottom}
                strokeDasharray="3 3"
                className="stroke-ink-muted"
              />
            )}
            {innings.map((i) => (
              <polyline
                key={i.battingSide + i.team}
                points={[{ legalBalls: 0, total: 0 }, ...i.overList]
                  .map((o) => `${p.x(o.legalBalls / bpo)},${p.y(o.total)}`)
                  .join(' ')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={STROKE[i.battingSide]}
              />
            ))}
            {innings.flatMap((i) =>
              i.overList.flatMap((o) =>
                Array.from({ length: o.wickets }, (_, j) => (
                  <circle
                    key={`${i.team}-${o.over}-${j}`}
                    cx={p.x(o.legalBalls / bpo)}
                    cy={p.y(o.total) - j * 9}
                    r={4}
                    strokeWidth={2}
                    className="fill-ink stroke-surface"
                  />
                )),
              ),
            )}
            {/* Names at the line ends only when they fit; the legend always names the teams. */}
            {innings.every((i) => i.team.length <= 8) &&
              ends.map(({ i, y }) => (
                <text
                  key={i.team}
                  x={p.right + 6}
                  y={y}
                  fontSize="12"
                  fontWeight="700"
                  className="fill-ink"
                >
                  {i.team}
                </text>
              ))}
          </Axes>
        );
      }}
    </Frame>
  );
}

const runsText = (runs: number, wickets: number) =>
  `${runs} run${runs === 1 ? '' : 's'}${wickets ? `, ${wickets} wkt` : ''}`;

function Manhattan({ innings }: { innings: InningsChart[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const overs = Math.max(1, ...innings.map((i) => Math.max(i.oversLimit ?? 0, i.overList.length)));
  const max = Math.max(6, ...innings.flatMap((i) => i.overList.map((o) => o.runs)));
  const inOver = (i: InningsChart, over: number) => i.overList.find((o) => o.over === over);
  const cell = (i: InningsChart, over: number) => {
    const o = inOver(i, over);
    return o ? runsText(o.runs, o.wickets) : '–';
  };
  return (
    <Frame
      legend={[
        ...innings.map((i) => ({ label: i.team, swatch: boxSwatch(i.battingSide) })),
        { label: 'Wicket', swatch: WICKET_SWATCH },
      ]}
      readout={
        sel === null
          ? null
          : `Over ${sel} · ${innings.map((i) => `${i.team} ${cell(i, sel)}`).join(' · ')}`
      }
      summary={manhattanSummary(innings)}
      table={{
        cols: ['Over', ...innings.map((i) => i.team)],
        rows: Array.from({ length: overs }, (_, k) => ({
          over: k + 1,
          cells: innings.map((i) => cell(i, k + 1)),
        })).filter((row) => row.cells.some((c) => c !== '–')),
      }}
    >
      {(width) => {
        const p = plot(width, 170, overs, max, 12);
        const n = Math.max(1, innings.length);
        // A 2px gap between the bars of one over, and room on either side of the group.
        const bw = Math.max(2, Math.min(12, (p.per - 4 - 2 * (n - 1)) / n));
        return (
          <Axes p={p} overs={overs} centred onPick={setSel} label={manhattanSummary(innings)}>
            {sel !== null && (
              <rect
                x={p.x(sel - 1)}
                y={p.top}
                width={p.per}
                height={p.bottom - p.top}
                className="fill-surface-muted"
              />
            )}
            {innings.flatMap((i, k) =>
              i.overList.map((o) => {
                const x = p.x(o.over - 1) + (p.per - n * bw - 2 * (n - 1)) / 2 + k * (bw + 2);
                const y = p.y(o.runs);
                const r = Math.min(3, bw / 2, p.bottom - y);
                return (
                  <g key={`${i.team}-${o.over}`}>
                    <path
                      d={`M${x},${p.bottom} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${p.bottom} Z`}
                      className={FILL[i.battingSide]}
                    />
                    {Array.from({ length: o.wickets }, (_, j) => (
                      <circle
                        key={j}
                        cx={x + bw / 2}
                        cy={y - 6 - j * 8}
                        r={3.5}
                        strokeWidth={2}
                        className="fill-ink stroke-surface"
                      />
                    ))}
                  </g>
                );
              }),
            )}
          </Axes>
        );
      }}
    </Frame>
  );
}

function RunRate({ innings, bpo }: { innings: InningsChart[]; bpo: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const overs = oversOf(innings, bpo);
  const chase = innings.length > 1 ? innings.at(-1)! : null;
  const needed = chase ? neededRates(chase, bpo) : [];
  const start =
    chase && chase.target !== null && chase.ballsLimit !== null
      ? (chase.target * bpo) / chase.ballsLimit
      : null;
  const neededPoints =
    chase && start !== null
      ? [
          { x: 0, v: start },
          ...chase.overList.flatMap((o, k) => {
            const v = needed[k];
            return v === null || v === undefined ? [] : [{ x: o.legalBalls / bpo, v }];
          }),
        ]
      : [];
  const rateAfter = (i: InningsChart, over: number) => {
    const o = i.overList.find((p) => p.over === over);
    return o ? rate(o.total, o.legalBalls, bpo) : '–';
  };
  const neededAfter = (over: number) => {
    const k = chase ? chase.overList.findIndex((o) => o.over === over) : -1;
    const v = k >= 0 ? needed[k] : null;
    return v === null || v === undefined ? '–' : v.toFixed(2);
  };
  const max = Math.max(
    6,
    ...innings.flatMap((i) => i.overList.map((o) => (o.total * bpo) / Math.max(1, o.legalBalls))),
    ...neededPoints.map((n) => n.v),
  );
  const hasNeeded = neededPoints.length > 0;
  return (
    <Frame
      legend={[
        ...innings.map((i) => ({ label: `${i.team} run rate`, swatch: lineSwatch(i.battingSide) })),
        ...(hasNeeded && chase
          ? [
              {
                label: `${chase.team} needed`,
                swatch: 'border-ink-muted inline-block w-4 border-t-2 border-dashed',
              },
            ]
          : []),
      ]}
      readout={
        sel === null
          ? null
          : `After over ${sel} · ${innings.map((i) => `${i.team} ${rateAfter(i, sel)}`).join(' · ')}${
              hasNeeded && neededAfter(sel) !== '–' ? ` · needed ${neededAfter(sel)}` : ''
            }`
      }
      summary={rateSummary(innings, bpo)}
      table={{
        cols: ['After over', ...innings.map((i) => i.team), ...(hasNeeded ? ['Needed'] : [])],
        rows: Array.from({ length: overs }, (_, k) => ({
          over: k + 1,
          cells: [
            ...innings.map((i) => rateAfter(i, k + 1)),
            ...(hasNeeded ? [neededAfter(k + 1)] : []),
          ],
        })).filter((row) => row.cells.some((c) => c !== '–')),
      }}
    >
      {(width) => {
        const p = plot(width, 190, overs, max, 56);
        const lastNeeded = neededPoints.at(-1);
        return (
          <Axes
            p={p}
            overs={overs}
            centred={false}
            onPick={setSel}
            label={rateSummary(innings, bpo)}
          >
            {sel !== null && (
              <line
                x1={p.x(sel)}
                x2={p.x(sel)}
                y1={p.top}
                y2={p.bottom}
                strokeDasharray="3 3"
                className="stroke-ink-muted"
              />
            )}
            {hasNeeded && (
              <polyline
                points={neededPoints.map((n) => `${p.x(n.x)},${p.y(n.v)}`).join(' ')}
                fill="none"
                strokeWidth={2}
                strokeDasharray="5 4"
                className="stroke-ink-muted"
              />
            )}
            {innings.map((i) => (
              <polyline
                key={i.battingSide + i.team}
                points={i.overList
                  .map(
                    (o) =>
                      `${p.x(o.legalBalls / bpo)},${p.y((o.total * bpo) / Math.max(1, o.legalBalls))}`,
                  )
                  .join(' ')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={STROKE[i.battingSide]}
              />
            ))}
            {lastNeeded && (
              <text
                x={p.x(lastNeeded.x) + 6}
                y={p.y(lastNeeded.v) + 4}
                fontSize="12"
                fontWeight="700"
                className="fill-ink"
              >
                Needed
              </text>
            )}
          </Axes>
        );
      }}
    </Frame>
  );
}

function Partnerships({ innings }: { innings: InningsChart[] }) {
  // The latest innings first: the one people are following.
  const [shown, setShown] = useState(innings.length - 1);
  const inn = innings[Math.min(shown, innings.length - 1)]!;
  const most = Math.max(1, ...inn.stands.map((s) => s.runs));
  return (
    <div className="flex flex-col gap-3">
      {innings.length > 1 && (
        <div role="group" aria-label="Innings" className="flex gap-2">
          {innings.map((i, k) => (
            <button
              key={i.team + k}
              type="button"
              aria-pressed={k === shown}
              onClick={() => setShown(k)}
              className={`rounded-button min-h-11 flex-1 border-2 px-3 text-sm font-semibold ${
                k === shown ? 'border-brand bg-surface-muted' : 'border-line'
              }`}
            >
              {i.team} innings
            </button>
          ))}
        </div>
      )}
      <ol className="flex flex-col gap-2.5">
        {inn.stands.map((s, k) => (
          <li key={k} className="flex flex-col gap-1">
            <div className="flex justify-between gap-2 text-sm">
              <span>
                <span className="text-ink-muted font-semibold">{ordinal(s.wicket)}</span>{' '}
                {s.names.join(' & ')}
              </span>
              <span className="font-bold whitespace-nowrap">
                {s.runs}
                {s.unbroken ? '*' : ''} ({s.balls})
              </span>
            </div>
            <div className="bg-surface-muted h-2.5 rounded">
              <div
                className={`${BG[inn.battingSide]} h-2.5 rounded`}
                style={{ width: `${Math.max(2, (s.runs / most) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm">
        {standsSummary(inn)}
        {inn.stands.some((s) => s.unbroken) ? ' * not out.' : ''}
      </p>
    </div>
  );
}

function Phases({ innings, bpo }: { innings: InningsChart[]; bpo: number }) {
  const names = [...new Set(innings.flatMap((i) => i.phases.map((p) => p.name)))];
  const overs = (name: string) => {
    const p = innings
      .find((i) => i.phases.some((q) => q.name === name))!
      .phases.find((q) => q.name === name)!;
    return p.fromOver === p.toOver ? `${p.fromOver}` : `${p.fromOver}–${p.toOver}`;
  };
  const rateOf = (i: InningsChart, name: string) => {
    const p = i.phases.find((q) => q.name === name);
    return p && p.legalBalls > 0 ? (p.runs * bpo) / p.legalBalls : null;
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink-muted text-sm">
        The powerplay comes from the match’s rules; the last quarter of the overs is the death.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className="text-ink-muted border-line border-b px-2 py-2 text-left font-semibold"
              >
                Phase
              </th>
              {innings.map((i) => (
                <th
                  key={i.team}
                  scope="col"
                  className="text-ink-muted border-line border-b px-2 py-2 text-left font-semibold"
                >
                  {i.team}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {names.map((name) => {
              const rates = innings.map((i) => rateOf(i, name));
              const known = rates.filter((r): r is number => r !== null);
              const best = known.length > 1 ? Math.max(...known) : null;
              return (
                <tr key={name}>
                  <th scope="row" className="border-line border-b px-2 py-2 text-left font-bold">
                    {name}
                    <span className="text-ink-muted block text-xs font-normal">
                      overs {overs(name)}
                    </span>
                  </th>
                  {innings.map((i, k) => {
                    const p = i.phases.find((q) => q.name === name);
                    const r = rates[k] ?? null;
                    return (
                      <td
                        key={i.team}
                        className={`border-line border-b px-2 py-2 ${r !== null && r === best ? 'font-bold' : ''}`}
                      >
                        {p && p.legalBalls > 0 ? `${p.runs}/${p.wickets}` : '–'}
                        {r !== null && (
                          <span className="text-ink-muted block text-xs font-normal">
                            {r.toFixed(2)} an over
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {innings.length > 1 && (
        <p className="text-ink-muted text-sm">Bold: the faster side in each phase.</p>
      )}
    </div>
  );
}
