import type { MatchState } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { TeamBadge } from '../../components/TeamBadge';
import { Celebration } from '../commentary/Celebration';
import { commentary } from '../commentary/commentary';
import { ScorecardView } from '../scoring/ScorecardView';
import { Header } from '../scoring/ScoringScreen';
import { scorecard } from '../scoring/scorecard';
import { ballLog, resultText, type Roster } from '../scoring/session';
import { rosterOf } from '../scoring/use-scoring';
import { preview } from './preview';
import { ShareSummary } from '../summary/ShareSummary';
import { TournamentChaseNeed } from '../tournaments/WhatTheyNeed';
import { ShareLiveLink } from './ShareLiveLink';
import { useLiveMatch } from './use-live-match';

/** After this long without new balls, viewers are told when the score was last updated. */
const STALE_MS = 2 * 60_000;

/** The public live score: no sign-in, read-only, updated as the scorer's balls arrive. */
export function LivePage() {
  const { matchId = '' } = useParams();
  const live = useLiveMatch(matchId);

  if (live.status === 'loading') return <p className="text-ink-muted p-6">Loading the score…</p>;
  if (live.status === 'unavailable') {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">This match isn’t public</h1>
        <p className="text-ink-muted">
          The link may be wrong, or the scorer made the match private.
        </p>
        <Link to="/" className="text-brand font-semibold">
          Go to Cricoraa
        </Link>
      </main>
    );
  }

  const { match, events, state, updatedAt } = live;
  const roster = rosterOf(match);
  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const comms = state ? commentary(state.conditions, events, roster) : [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 pb-8 md:max-w-3xl lg:max-w-[85rem] lg:px-6 lg:pt-6">
      <header className="bg-hero text-hero-ink lg:rounded-card flex flex-col gap-1 px-4 pt-4 pb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex shrink-0 gap-1">
              <TeamBadge team={match.home} />
              <TeamBadge team={match.away} />
            </span>
            <h1 className="text-2xl font-bold">
              {match.home.name} v {match.away.name}
            </h1>
          </div>
          <ShareLiveLink
            matchId={match.id}
            text={preview({ home: match.home.name, away: match.away.name, state }).title}
            label="Share"
            className="bg-hero-ink text-hero rounded-button shrink-0 px-4 py-2 text-sm font-semibold"
          />
        </div>
        <p className="text-hero-muted text-xs font-semibold tracking-wide uppercase">
          {parsePlayingConditions(match.playing_conditions).name}
          {match.ground && ` · ${match.ground}`}
        </p>
        {match.tournaments && (
          <Link to={`/t/${match.tournaments.slug}`} className="text-sm font-semibold underline">
            {match.tournaments.name}
          </Link>
        )}
      </header>
      <Celebration lines={comms} />
      <Freshness updatedAt={updatedAt} finished={!!state?.result} />
      {state ? (
        <>
          <LiveScore state={state} events={events} roster={roster} names={names} />
          <TournamentChaseNeed
            tournamentId={match.tournament_id}
            matchId={match.id}
            state={state}
          />
        </>
      ) : (
        <p className="text-ink-muted px-4">The match hasn’t started yet.</p>
      )}
      {state && state.innings.length > 0 && (
        <div className="flex flex-col gap-3 px-4">
          <div className="grid lg:justify-start">
            <ShareSummary match={match} events={events} result={state.result} />
          </div>
          <ScorecardView
            cards={scorecard(state.conditions, events, roster)}
            match={match}
            commentary={comms}
            sideCommentary
            linkPlayers
          />
        </div>
      )}
      <p className="text-ink-muted px-4 text-center text-xs">
        Scored live on{' '}
        <Link to="/" className="text-brand font-semibold">
          Cricoraa
        </Link>
      </p>
    </main>
  );
}

function LiveScore({
  state,
  events,
  roster,
  names,
}: {
  state: MatchState;
  events: MatchEvent[];
  roster: Roster;
  names: Record<string, string>;
}) {
  const log = useMemo(() => ballLog(state.conditions, events), [state.conditions, events]);
  return (
    <>
      {(state.innings.length > 0 || !state.result) && (
        <Header state={state} names={names} roster={roster} log={log} wide />
      )}
      {state.result && (
        <p className="text-score bg-surface border-line rounded-card mx-4 border p-3 text-center text-lg font-bold">
          {resultText(state.result, roster)}
        </p>
      )}
    </>
  );
}

/** "Updated 4 min ago" when the scorer's phone hasn't synced for a while. */
function Freshness({ updatedAt, finished }: { updatedAt: string | null; finished: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (finished) return null;
  if (!updatedAt) return <p className="text-ink-muted px-4 text-xs">● Live</p>;
  const age = now - new Date(updatedAt).getTime();
  if (age < STALE_MS) return <p className="text-boundary px-4 text-xs font-semibold">● Live</p>;
  const minutes = Math.round(age / 60_000);
  return (
    <p className="text-extra px-4 text-xs font-semibold">
      Updated {minutes} min ago. The scorer may have no signal; the score catches up when they do.
    </p>
  );
}
