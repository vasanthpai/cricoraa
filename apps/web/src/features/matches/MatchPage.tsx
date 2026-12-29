import { parsePlayingConditions, type MatchEvent, type PlayingConditions } from '@cricoraa/schema';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { HiddenNotice } from '../../components/HiddenNotice';
import { COLUMNS, PAGE } from '../../components/page';
import { loadEvents } from '../../lib/outbox';
import { catchUpWithServer, readServerEvents } from '../../lib/sync-client';
import { MatchBand } from '../live/MatchBand';
import { matchContext } from '../live/match-band';
import { MatchSide } from '../live/MatchSide';
import { OverlaySetup } from '../overlay/OverlaySetup';
import { ScreenSetup } from '../screen/ScreenSetup';
import { ShareLiveLink } from '../live/ShareLiveLink';
import { ShareSummary } from '../summary/ShareSummary';
import { replay } from '@cricoraa/engine';
import { commentary } from '../commentary/commentary';
import { scoringChanges } from './change-history';
import { ScorecardView } from '../scoring/ScorecardView';
import { scorecard } from '../scoring/scorecard';
import { rosterOf } from '../scoring/use-scoring';
import { battingFirst, describeConditions, type Side } from './setup';
import { useMatch } from './api';
import { helpOpenUntil } from './fix-match';
import { FixMatch } from './FixMatch';
import { useAuth } from '../auth/auth-context';
import { matchCharts } from '../charts/charts';

/** A created match: rules, toss and XIs, the way into scoring, and the scorecard so far. */
export function MatchPage() {
  const { matchId = '' } = useParams();
  const match = useMatch(matchId);
  const auth = useAuth();
  const userId = auth.status === 'signedIn' ? auth.user.id : null;
  const mine = match.data?.created_by === userId || match.data?.assigned_scorer_id === userId;
  // Only the match's people and an admin they asked in are told about the help.
  const asSupport = !!match.data && !mine && helpOpenUntil(match.data) !== null;
  const { events, refresh } = useMatchEvents(matchId, asSupport);
  const scored = events.length > 0;

  if (match.isPending) return <p className="text-ink-muted p-6">Loading match…</p>;
  if (!match.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <p role="alert" className="text-wicket">
          {match.isError ? 'Couldn’t load this match. Check your connection.' : 'Match not found.'}
        </p>
        <Link to="/" className="text-brand font-semibold">
          Back home
        </Link>
      </main>
    );
  }

  const { home, away, toss, playing_conditions: conditions } = match.data;
  const hidden = match.data.hidden_pages ?? match.data.tournaments?.hidden_pages;
  const team: Record<Side, { id: string; name: string }> = { home, away };
  const xi = (side: Side) =>
    match
      .data!.match_players.filter((entry) => entry.team_id === team[side].id)
      // No batting order yet (the scorer picks batters as they come in), so sort by name.
      .sort((a, b) => a.players.name.localeCompare(b.players.name));
  const state = stateOf(conditions, events);
  const roster = rosterOf(match.data);
  const parsed = parsePlayingConditions(conditions);
  const cards = scored ? scorecard(parsed, events, roster) : [];
  const lines = scored ? commentary(parsed, events, roster) : [];

  return (
    <main className={PAGE}>
      <MatchBand
        home={home}
        away={away}
        state={state}
        roster={rosterOf(match.data)}
        meta={[conditions.name, describeConditions(conditions), match.data.ground]
          .filter(Boolean)
          .join(' · ')}
        context={matchContext({
          tournamentId: match.data.tournament_id,
          tournament: match.data.tournaments,
          userId: auth.status === 'signedIn' ? auth.user.id : null,
        })}
        live={!!state && state.innings.length > 0 && !state.result}
        className="rounded-card"
      />
      {hidden && (
        <HiddenNotice page={hidden} what={match.data.hidden_pages ? 'match' : 'tournament'} />
      )}
      <div className={`${COLUMNS} lg:grid-cols-2`}>
        {toss && (
          <p className="bg-surface border-line rounded-card border p-4">
            {team[toss.winner].name} won the toss and chose to {toss.choice}.{' '}
            <strong className="text-score">{team[battingFirst(toss)].name} bat first.</strong>
          </p>
        )}
        <div className="flex flex-col gap-6 lg:gap-4">
          {hidden ? null : match.data.visibility === 'public' ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-ink-muted text-sm">Anyone with the link can watch live.</p>
                <ShareLiveLink matchId={match.data.id} text={`${home.name} v ${away.name}, live`} />
              </div>
              {(mine || asSupport) && (
                <>
                  <ScreenSetup matchId={match.data.id} />
                  <OverlaySetup
                    matchId={match.data.id}
                    tournament={match.data.tournament_id !== null}
                  />
                </>
              )}
            </>
          ) : (
            <p className="text-ink-muted text-sm">Only you can see this match.</p>
          )}
          {match.data.status === 'completed' && !toss ? (
            // Decided without play (a walkover, or abandoned before the toss).
            <p className="text-ink-muted text-sm">
              This match has a result without being played. It can be changed on the tournament
              page.
            </p>
          ) : match.data.tournament_id && !toss ? (
            // A tournament fixture nobody has started: the XIs and toss come first.
            <Link
              to={`/tournaments/${match.data.tournament_id}/fixtures/${match.data.id}/start`}
              className="bg-brand text-brand-ink rounded-button cut px-4 py-3 text-center font-semibold"
            >
              Pick the XIs and toss
            </Link>
          ) : (
            <Link
              to={`/matches/${match.data.id}/score`}
              className="bg-brand text-brand-ink rounded-button cut px-4 py-3 text-center font-semibold"
            >
              {asSupport ? 'Open scoring to fix it' : scored ? 'Continue scoring' : 'Start scoring'}
            </Link>
          )}
        </div>
      </div>
      {toss && (mine || asSupport) && (
        <FixMatch
          match={match.data}
          state={state}
          events={events}
          asSupport={asSupport}
          onMoved={refresh}
        />
      )}
      {scored && (
        // A computer: the tabs in one readable column, the match at a glance beside them.
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-8">
          <section aria-label="Scorecard so far" className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Scorecard</h2>
              <ShareSummary match={match.data} events={events} result={state?.result ?? null} />
            </div>
            <ScorecardView
              cards={cards}
              match={match.data}
              startOnCommentary
              commentary={lines}
              changes={scoringChanges(parsed, events, roster)}
              charts={
                scored
                  ? {
                      innings: matchCharts(parsed, events, roster),
                      ballsPerOver: parsed.ballsPerOver,
                    }
                  : undefined
              }
            />
          </section>
          {state && (
            <div className="hidden w-96 shrink-0 lg:block">
              <MatchSide
                match={match.data}
                state={state}
                events={events}
                roster={roster}
                names={namesOf(roster)}
                cards={cards}
                lines={lines}
              />
            </div>
          )}
        </div>
      )}
      {/* Before the first ball, the XIs; after it, the scorecard's Squads tab shows them. */}
      {!scored && toss && (
        <div className="grid gap-6 md:grid-cols-2 lg:gap-8">
          {(['home', 'away'] as const).map((side) => (
            <section
              key={side}
              aria-label={`${team[side].name} XI`}
              className="flex flex-col gap-2"
            >
              <h2 className="font-semibold">{team[side].name} XI</h2>
              <ol className="bg-surface border-line rounded-card flex flex-col gap-1 border p-4">
                {xi(side).map((entry) => (
                  <li key={entry.players.id}>
                    {entry.players.name}
                    {entry.is_captain && <span className="text-ink-muted"> (c)</span>}
                    {entry.is_keeper && <span className="text-ink-muted"> (wk)</span>}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

/** Events scored for this match on this phone, with anything support added since. */
function useMatchEvents(matchId: string, asSupport: boolean) {
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const held = await loadEvents(matchId);
      // Support has no copy until they score, and it isn't theirs to keep: only look.
      const shown = held.length === 0 && asSupport ? await readServerEvents(matchId) : held;
      if (!cancelled) setEvents(shown);
      const newer = await catchUpWithServer(matchId);
      if (newer && !cancelled) setEvents(newer);
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, asSupport, round]);
  const refresh = useCallback(() => setRound((n) => n + 1), []);
  return { events, refresh };
}

const stateOf = (conditions: PlayingConditions, events: MatchEvent[]) => {
  const replayed = replay(parsePlayingConditions(conditions), events);
  return replayed.ok ? replayed.value : null;
};

const namesOf = (roster: ReturnType<typeof rosterOf>) =>
  Object.fromEntries([...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]));
