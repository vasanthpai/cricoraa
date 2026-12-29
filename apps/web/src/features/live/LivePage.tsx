import type { MatchState } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { PageNotAvailable } from '../../components/PageNotAvailable';
import { PublicFooter } from '../../components/PublicFooter';
import { Celebration } from '../commentary/Celebration';
import { commentary } from '../commentary/commentary';
import { scoringChanges } from '../matches/change-history';
import { ScorecardView } from '../scoring/ScorecardView';
import { Header } from '../scoring/ScoreHeader';
import { scorecard } from '../scoring/scorecard';
import { ballLog, type Roster } from '../scoring/session';
import { rosterOf } from '../scoring/roster';
import { preview } from './preview';
import { ShareSummary } from '../summary/ShareSummary';
import { TournamentChaseNeed } from '../tournaments/WhatTheyNeed';
import { MatchBand } from './MatchBand';
import { matchContext } from './match-band';
import { MatchSide } from './MatchSide';
import { ShareLiveLink } from './ShareLiveLink';
import { useLiveMatch } from './use-live-match';
import { matchCharts } from '../charts/charts';

/** After this long without new balls, viewers are told when the score was last updated. */
const STALE_MS = 2 * 60_000;

/** The public live score: no sign-in, read-only, updated as the scorer's balls arrive. */
export function LivePage() {
  const { matchId = '' } = useParams();
  const live = useLiveMatch(matchId);
  const now = useNow();

  if (live.status === 'loading') return <p className="text-ink-muted p-6">Loading the score…</p>;
  if (live.status === 'unavailable') return <PageNotAvailable />;

  const { match, events, state, updatedAt } = live;
  const stale = isStale(updatedAt, now);
  const roster = rosterOf(match);
  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const comms = state ? commentary(state.conditions, events, roster) : [];
  const cards = state ? scorecard(state.conditions, events, roster) : [];
  const changes = state ? scoringChanges(state.conditions, events, roster) : [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 pb-8 md:max-w-3xl lg:max-w-7xl lg:px-6 lg:pt-6">
      <MatchBand
        home={match.home}
        away={match.away}
        state={state}
        roster={roster}
        meta={[parsePlayingConditions(match.playing_conditions).name, match.ground]
          .filter(Boolean)
          .join(' · ')}
        context={matchContext({
          tournamentId: match.tournament_id,
          tournament: match.tournaments,
          userId: null,
        })}
        live={!!state && state.innings.length > 0 && !state.result && !stale}
        actions={
          <ShareLiveLink
            matchId={match.id}
            text={preview({ home: match.home.name, away: match.away.name, state }).title}
            label="Share"
            className="bg-brand text-brand-ink rounded-button cut font-display px-5 py-2 text-base font-bold tracking-wide uppercase"
          />
        }
      />
      <Celebration lines={comms} />
      {stale && !state?.result && <StaleNote updatedAt={updatedAt!} now={now} />}
      {state ? (
        // One live box: above the tabs on a phone, at the top of the side column on a computer,
        // where the tabs stay one readable column with the match at a glance beside them.
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-4 lg:px-4">
          <div className="lg:col-start-2 lg:row-start-1">
            <LiveScore state={state} events={events} roster={roster} names={names} />
          </div>
          <div className="flex min-w-0 flex-col gap-3 px-4 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:px-0">
            <TournamentChaseNeed
              tournamentId={match.tournament_id}
              matchId={match.id}
              state={state}
            />
            {state.innings.length > 0 && (
              <>
                <div className="grid lg:justify-start">
                  <ShareSummary match={match} events={events} result={state.result} />
                </div>
                <ScorecardView
                  cards={cards}
                  match={match}
                  commentary={comms}
                  changes={changes}
                  startOnCommentary
                  linkPlayers
                  charts={
                    state
                      ? {
                          innings: matchCharts(state.conditions, events, roster),
                          ballsPerOver: state.conditions.ballsPerOver,
                        }
                      : undefined
                  }
                />
              </>
            )}
          </div>
          {state.innings.length > 0 && (
            <div className="hidden lg:col-start-2 lg:row-start-2 lg:block">
              <MatchSide
                match={match}
                state={state}
                events={events}
                roster={roster}
                names={names}
                cards={cards}
                lines={comms}
                live={false}
              />
            </div>
          )}
        </div>
      ) : (
        <p className="text-ink-muted px-4">The match hasn’t started yet.</p>
      )}
      <PublicFooter>Scored live on</PublicFooter>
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
  // Once it's over, the band has the result and the scorecard has the rest.
  if (state.result) return null;
  return (
    <Header state={state} names={names} roster={roster} log={log} showScore={false} flush="wide" />
  );
}

/** Ticks every 30 seconds, so "updated 4 min ago" stays true. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const isStale = (updatedAt: string | null, now: number) =>
  !!updatedAt && now - new Date(updatedAt).getTime() >= STALE_MS;

/** When the scorer's phone hasn't synced for a while. */
function StaleNote({ updatedAt, now }: { updatedAt: string; now: number }) {
  const minutes = Math.round((now - new Date(updatedAt).getTime()) / 60_000);
  return (
    <p className="text-extra px-4 text-xs font-semibold">
      Updated {minutes} min ago. The scorer may have no signal; the score catches up when they do.
    </p>
  );
}
