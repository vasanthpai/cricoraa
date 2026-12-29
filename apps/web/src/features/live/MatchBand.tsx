import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { TeamBadge, type TeamLook } from '../../components/TeamBadge';
import type { Roster } from '../scoring/session';
import {
  playerOfMatch,
  statusLine,
  teamLines,
  type BandState,
  type MatchContext,
} from './match-band';

/**
 * The top of a match page, like a TV score band: a row per team with its score, the batting
 * side marked, and the result or what the chase needs. In themes without panels it sits on
 * the page, with no padding and no stripe.
 */
export function MatchBand({
  home,
  away,
  state,
  roster,
  meta,
  context,
  live = false,
  actions,
  className = 'lg:rounded-card',
}: {
  home: TeamLook;
  away: TeamLook;
  state: BandState | null;
  roster: Roster;
  /** "T8 · Maidan Ground". */
  meta: string;
  /** The tournament it belongs to (a link where the viewer can open it), or "Quick match". */
  context?: MatchContext;
  live?: boolean;
  actions?: ReactNode;
  /** Full width on a phone on the live page; a card inside a padded page. */
  className?: string;
}) {
  const teams = { home, away };
  const status = statusLine(state, roster);
  const award = playerOfMatch(state, roster);
  return (
    <section
      aria-label="Match score"
      className={`bg-panel text-panel-ink p-panel relative overflow-hidden ${className}`}
    >
      <span
        aria-hidden="true"
        className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-48 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
      />
      <div className="relative flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2 lg:w-[36rem]">
          {context &&
            (context.to ? (
              <Link
                to={context.to}
                className="bg-accent text-accent-ink cut font-display self-start px-3 py-1 text-sm font-bold tracking-wider uppercase hover:underline"
              >
                {context.label} ›
              </Link>
            ) : (
              <span className="border-panel-muted text-panel-muted font-display self-start border px-2.5 py-0.5 text-sm font-bold tracking-wider uppercase">
                {context.label}
              </span>
            ))}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-display text-xl font-bold tracking-wide uppercase">
              {home.name} v {away.name}
            </h1>
            {live && (
              <span className="font-display text-panel-wicket flex items-center gap-1.5 text-sm font-bold tracking-widest uppercase">
                <span aria-hidden="true" className="bg-panel-wicket size-2 rounded-full" />
                Live
              </span>
            )}
          </div>
          <p className="text-panel-muted text-xs font-semibold tracking-wide uppercase">{meta}</p>
          <ul aria-label="Teams" className="flex flex-col gap-1">
            {teamLines(state).map((line) => (
              <li
                key={line.side}
                className={`bg-panel-row flex items-center gap-3 py-2 pr-3 ${
                  line.batting ? 'border-accent border-l-4 pl-2' : 'pl-3'
                }`}
              >
                <TeamBadge team={teams[line.side]} />
                <span className="font-display min-w-0 flex-1 truncate text-xl font-bold tracking-wide uppercase">
                  {teams[line.side].name}
                </span>{' '}
                {line.score ? (
                  <>
                    <span className="font-display text-3xl leading-none font-extrabold tabular-nums lg:text-4xl">
                      {line.score}
                    </span>{' '}
                    <span className="font-display text-panel-muted w-16 text-right">
                      {line.overs} ov
                    </span>
                  </>
                ) : (
                  <span className="text-panel-muted text-sm">Yet to bat</span>
                )}
                {line.batting && <span className="sr-only">, batting</span>}
              </li>
            ))}
          </ul>
          {status && (
            <p className="font-display text-panel-brand text-lg font-bold tracking-wide uppercase">
              {status}
            </p>
          )}
          {award && (
            <p className="text-sm">
              <span className="text-panel-muted font-semibold tracking-wide uppercase">
                Player of the match
              </span>{' '}
              <span className="font-bold">{award.name}</span>{' '}
              <span className="text-panel-muted">{award.team}</span>
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </section>
  );
}
