import type { MatchState } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useMemo, type ReactNode } from 'react';
import type { CommentaryLine } from '../commentary/commentary';
import type { MatchDetails } from '../matches/api';
import { battingFirst } from '../matches/setup';
import { Header } from '../scoring/ScoreHeader';
import type { InningsCard } from '../scoring/scorecard';
import { ballLog, type Names, type Roster } from '../scoring/session';
import { latestBalls, topPerformers } from './match-side';

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="bg-surface border-line rounded-card flex flex-col gap-2.5 border p-4 text-sm"
    >
      <h2 className="font-display text-base font-bold tracking-wide uppercase">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Beside the tabs on a computer (ADR 0020): who is in and this over while the match is live,
 * the latest balls, the top performers and the match details. The tabs stay one readable
 * column; this uses the rest of the width.
 */
export function MatchSide({
  match,
  state,
  events,
  roster,
  names,
  cards,
  lines,
  live = true,
}: {
  match: MatchDetails;
  state: MatchState;
  events: MatchEvent[];
  roster: Roster;
  names: Names;
  cards: InningsCard[];
  lines: CommentaryLine[];
  /** Shows the live box; the live page places its own, so it is never on the page twice. */
  live?: boolean;
}) {
  const log = useMemo(() => ballLog(state.conditions, events), [state.conditions, events]);
  const latest = latestBalls(lines);
  const top = topPerformers(cards, roster);
  const team = { home: match.home, away: match.away };
  const toss = match.toss;
  return (
    <aside aria-label="Match at a glance" className="flex flex-col gap-4">
      {live && !state.result && state.innings.length > 0 && (
        <Header state={state} names={names} roster={roster} log={log} showScore={false} flush />
      )}
      {latest.length > 0 && (
        <Box title="Latest">
          <ol className="flex flex-col gap-1.5">
            {latest.map((line) => (
              <li key={line.id}>
                <strong className="font-score">{line.over}</strong> {line.text}
              </li>
            ))}
          </ol>
        </Box>
      )}
      {top.length > 0 && (
        <Box title="Top performers">
          <ul className="flex flex-col gap-1.5">
            {top.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>
                  {p.name} <span className="text-ink-muted">({p.team})</span>
                </span>
                <strong className="font-score">{p.figure}</strong>
              </li>
            ))}
          </ul>
        </Box>
      )}
      <Box title="Match details">
        <p className="text-ink-muted leading-relaxed">
          {[
            parsePlayingConditions(match.playing_conditions).name,
            toss &&
              `${team[toss.winner].name} won the toss and chose to ${toss.choice}; ${team[battingFirst(toss)].name} batted first`,
            match.ground,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </Box>
    </aside>
  );
}
