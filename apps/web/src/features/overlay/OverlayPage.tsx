import { replay, type MatchState } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent, type PlayingConditions } from '@cricoraa/schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { TeamBadge } from '../../components/TeamBadge';
import { matchContext } from '../live/match-band';
import { topPerformers } from '../live/match-side';
import { useLiveMatch } from '../live/use-live-match';
import type { MatchDetails } from '../matches/api';
import { battingFigures, bowlingFigures, careerBallsPerOver, type Figure } from '../players/career';
import { usePlayerPage } from '../players/api';
import { panelBallStyle } from '../scoring/describe-ball';
import { rosterOf } from '../scoring/roster';
import { scorecard, type InningsCard } from '../scoring/scorecard';
import { battingFirst } from '../matches/setup';
import { ballLog, resultText, scoreboard, thisOver, type Roster } from '../scoring/session';
import {
  durationOf,
  newMoments,
  overlayOptions,
  partnership,
  playingXi,
  screenOf,
  shownCount,
  type Moment,
  type OverlayLayout,
  type Partnership,
} from './overlay';
import { Mark, Notice, Panel, Rows } from './overlay-parts';
import { TableScene } from './TableScene';
import { useTournamentFigures } from './use-overlay-tournament';

/**
 * The streaming overlay (ADR 0029): a page OBS shows as a Browser Source over the camera. The
 * background is see-through; the score, banners and cards come from the same live feed as the
 * match page, held back by the link's delay so they keep pace with the stream.
 */
export function OverlayPage() {
  const { matchId = '' } = useParams();
  const { search } = useLocation();
  const options = overlayOptions(search);
  const live = useLiveMatch(matchId);

  useEffect(() => {
    document.documentElement.classList.add('overlay');
    return () => document.documentElement.classList.remove('overlay');
  }, []);

  return (
    // Always the Broadcast look, whatever theme the computer running OBS has picked.
    <div data-theme="broadcast" data-mode="light" className="font-sans antialiased">
      {live.status === 'unavailable' && (
        <Notice>
          This match isn’t public, so it can’t be shown on a stream. Make it public on the match
          page, then reload this source.
        </Notice>
      )}
      {live.status === 'ready' && options.show === 'table' && <TableScene match={live.match} />}
      {live.status === 'ready' && live.loaded && options.show === 'score' && (
        <Overlay
          match={live.match}
          events={live.events}
          layout={options.layout}
          delayMs={options.delaySeconds * 1000}
        />
      )}
    </div>
  );
}

/** The events that arrived at least `delayMs` ago. Those there on loading count as old news. */
function useShownEvents(events: MatchEvent[], delayMs: number): MatchEvent[] {
  const arrivals = useRef<number[]>(events.map(() => 0));
  const [count, setCount] = useState(events.length);

  useEffect(() => {
    const at = Date.now();
    while (arrivals.current.length < events.length) arrivals.current.push(at);
  }, [events]);

  useEffect(() => {
    if (delayMs === 0) return;
    const timer = setInterval(
      () => setCount(shownCount(arrivals.current, Date.now(), delayMs)),
      250,
    );
    return () => clearInterval(timer);
  }, [delayMs]);

  const shown = delayMs === 0 ? events.length : Math.min(count, events.length);
  return useMemo(() => events.slice(0, shown), [events, shown]);
}

/** One banner or card at a time, in order, each for its own time on screen. */
function useMoment(
  conditions: PlayingConditions,
  shown: MatchEvent[],
  roster: Roster,
): Moment | null {
  const [queue, setQueue] = useState<Moment[]>([]);
  // How far the effective events have been announced; null until the first look.
  const announced = useRef<number | null>(null);

  useEffect(() => {
    const r = newMoments(conditions, shown, roster, announced.current ?? Number.MAX_SAFE_INTEGER);
    announced.current = r.resolvedLength;
    // A burst (a delay catching up, a reconnect) keeps only the latest few.
    if (r.moments.length > 0) setQueue((q) => [...q, ...r.moments].slice(-4));
  }, [conditions, shown, roster]);

  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), durationOf(current));
    return () => clearTimeout(timer);
  }, [current]);
  return current;
}

function Overlay({
  match,
  events,
  layout,
  delayMs,
}: {
  match: MatchDetails;
  events: MatchEvent[];
  layout: OverlayLayout;
  delayMs: number;
}) {
  const conditions = useMemo(
    () => parsePlayingConditions(match.playing_conditions),
    [match.playing_conditions],
  );
  const roster = useMemo(() => rosterOf(match), [match]);
  const shown = useShownEvents(events, delayMs);
  const state = useMemo(() => {
    const r = replay(conditions, shown);
    return r.ok ? r.value : null;
  }, [conditions, shown]);
  const moment = useMoment(conditions, shown, roster);
  const cards = useMemo(() => scorecard(conditions, shown, roster), [conditions, shown, roster]);
  const stand = useMemo(() => partnership(conditions, shown, roster), [conditions, shown, roster]);
  const screen = screenOf(state);
  const tournament = matchContext({
    tournamentId: match.tournament_id,
    tournament: match.tournaments,
    userId: null,
  });
  const label = match.tournament_id ? tournament.label : conditions.name;

  if (screen === 'waiting' || !state) {
    if (match.toss) return <BeforeMatch match={match} label={label} />;
    return <Notice>{label} · waiting for the first ball</Notice>;
  }
  if (screen === 'break')
    return <Break state={state} cards={cards} roster={roster} label={label} />;
  if (screen === 'result')
    return <Result state={state} cards={cards} roster={roster} label={label} />;

  const score = (
    <Score
      state={state}
      cards={cards}
      shown={shown}
      roster={roster}
      match={match}
      label={label}
      layout={layout}
      stand={stand}
    />
  );
  return (
    <>
      {score}
      {moment && (
        <div
          key={moment.key}
          className={`motion-safe:animate-overlay-in fixed ${
            layout === 'bar' ? 'bottom-[13.5rem] left-[3.75rem]' : 'top-24 left-[36rem]'
          }`}
        >
          <MomentView moment={moment} match={match} />
        </div>
      )}
    </>
  );
}

function Score({
  state,
  cards,
  shown,
  roster,
  match,
  label,
  layout,
  stand,
}: {
  state: MatchState;
  cards: InningsCard[];
  shown: MatchEvent[];
  roster: Roster;
  match: MatchDetails;
  label: string;
  layout: OverlayLayout;
  stand: Partnership | null;
}) {
  const board = scoreboard(state)!;
  const inn = state.innings.at(-1)!;
  const card = cards.at(-1);
  const names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const team = { home: match.home, away: match.away };
  const batting = roster[board.battingSide].name;
  const first = state.innings.length > 1 ? cards[0] : null;
  const over = thisOver(state, ballLog(state.conditions, shown));
  const bowler = card?.bowling.find((b) => b.playerId === inn.bowlerId);
  const batter = (id: string | null, striker: boolean) => {
    if (!id) return null;
    const b = inn.batters[id];
    return (
      <p key={id} className="flex justify-between gap-6 text-2xl font-semibold">
        <span>
          {names[id] ?? id}
          {striker && <span className="text-accent"> ●</span>}
        </span>
        <span>
          {b?.runs ?? 0} <span className="text-panel-muted">({b?.balls ?? 0})</span>
        </span>
      </p>
    );
  };
  const need = board.chase ? (
    <>
      <span className="font-display text-xl font-bold uppercase">Need</span>
      <span className="font-display text-4xl leading-none font-bold uppercase">
        {board.chase.need}
        {board.chase.ballsLeft !== null && ` off ${board.chase.ballsLeft}`}
      </span>
      <span className="text-base font-semibold">RRR {board.chase.requiredRate}</span>
    </>
  ) : (
    <>
      <span className="font-display text-xl font-bold uppercase">Run rate</span>
      <span className="font-display text-4xl leading-none font-bold">{board.runRate}</span>
    </>
  );
  // Shown once the pair has faced a ball: "0 (0)" says nothing.
  const standText =
    stand && (stand.runs > 0 || stand.balls > 0) ? `${stand.runs} (${stand.balls})` : null;
  const balls = (
    <ol className="flex gap-2" aria-label="This over">
      {over.map((b, i) => (
        <li
          key={i}
          className={`font-display flex size-10 items-center justify-center rounded-full border-2 text-lg font-bold ${panelBallStyle(b.label)}`}
        >
          {b.label}
        </li>
      ))}
    </ol>
  );

  if (layout === 'corner') {
    return (
      <section
        aria-label="Score"
        className="text-panel-ink fixed top-24 left-12 flex w-[31rem] flex-col"
      >
        <div className="bg-brand text-brand-ink flex items-center justify-between px-5 py-2">
          <span className="font-display truncate text-xl font-bold uppercase">{label}</span>
          {!state.result && (
            <span className="bg-wicket font-display px-2 text-base font-bold uppercase">Live</span>
          )}
        </div>
        <div className="bg-panel flex flex-col gap-3 px-5 py-4">
          <p className="flex items-baseline justify-between">
            <span className="font-display text-5xl leading-none font-bold uppercase">
              {batting} {board.runs}/{board.wickets}
            </span>
            <span className="font-display text-panel-muted text-2xl">{board.overs} ov</span>
          </p>
          {first && (
            <p className="font-display text-panel-muted text-xl uppercase">
              {first.title.replace(' innings', '')} {first.runs}/{first.wickets} ({first.overs})
            </p>
          )}
          <div className="border-panel-row flex flex-col gap-1.5 border-t pt-3">
            {batter(inn.strikerId, true)}
            {batter(inn.nonStrikerId, false)}
            {standText && (
              <p className="text-panel-muted flex justify-between text-xl font-semibold">
                <span>Partnership</span>
                <span>{standText}</span>
              </p>
            )}
            {bowler && (
              <p className="text-panel-muted flex justify-between text-xl font-semibold">
                <span>{bowler.name}</span>
                <span>
                  {bowler.overs}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}
                </span>
              </p>
            )}
          </div>
          {balls}
        </div>
        <div className="bg-accent text-accent-ink flex items-baseline justify-between gap-3 px-5 py-2">
          {board.chase ? (
            <>
              <span className="font-display text-2xl font-bold uppercase">
                Need {board.chase.need}
                {board.chase.ballsLeft !== null && ` off ${board.chase.ballsLeft}`}
              </span>
              <span className="text-lg font-semibold">RRR {board.chase.requiredRate}</span>
            </>
          ) : (
            <span className="font-display text-2xl font-bold uppercase">
              Run rate {board.runRate}
            </span>
          )}
        </div>
        <div className="pt-1.5">
          <Mark />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Score" className="fixed inset-x-[3.75rem] bottom-[2.6rem]">
      {standText && (
        <p className="bg-panel-row text-panel-ink font-display absolute bottom-full left-[8.6rem] flex gap-3 px-5 py-1 text-xl uppercase">
          <span className="text-panel-muted">Partnership</span>
          <b>{standText}</b>
          <span className="text-panel-muted normal-case">{stand!.names.join(' & ')}</span>
        </p>
      )}
      <div className="text-panel-ink flex h-[8.6rem] items-stretch">
        <div className="bg-brand flex w-[8.6rem] items-center justify-center">
          <TeamBadge team={team[board.battingSide]} size="lg" />
        </div>
        <div className="bg-panel border-panel-row flex flex-col justify-center gap-1 border-r px-7">
          <span className="font-display text-panel-muted text-xl uppercase">
            {first
              ? `${first.title.replace(' innings', '')} ${first.runs}/${first.wickets} · ${label}`
              : label}
          </span>
          <span className="font-display text-6xl leading-none font-bold whitespace-nowrap uppercase">
            {batting} {board.runs}/{board.wickets}{' '}
            <span className="text-panel-muted text-3xl">{board.overs}</span>
          </span>
        </div>
        <div className="bg-panel border-panel-row flex min-w-[20rem] flex-col justify-center gap-2 border-r px-7">
          {batter(inn.strikerId, true)}
          {batter(inn.nonStrikerId, false)}
        </div>
        <div className="bg-panel flex flex-1 flex-col justify-center gap-2 px-7">
          {bowler && (
            <p className="text-2xl font-semibold">
              {bowler.name}{' '}
              <span className="text-panel-muted">
                {bowler.overs}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}
              </span>
            </p>
          )}
          {balls}
        </div>
        <div className="bg-accent text-accent-ink flex flex-col justify-center px-8 [clip-path:polygon(1.3rem_0,100%_0,100%_100%,0_100%)]">
          {need}
        </div>
      </div>
      <div className="flex justify-end pt-1.5">
        <Mark />
      </div>
    </section>
  );
}

function MomentView({ moment, match }: { moment: Moment; match: MatchDetails }) {
  if (moment.kind === 'banner') {
    return (
      <div role="status" className="flex items-stretch">
        <span className="bg-accent text-accent-ink font-display flex items-center py-2 pr-16 pl-10 text-8xl leading-none font-bold uppercase [clip-path:polygon(0_0,100%_0,calc(100%-2.5rem)_100%,0_100%)]">
          {moment.title}
        </span>
        {moment.detail && (
          <span className="bg-panel text-panel-ink font-display -ml-5 flex items-center py-3 pr-10 pl-9 text-4xl font-bold uppercase">
            {moment.detail}
          </span>
        )}
      </div>
    );
  }
  if (moment.kind === 'wicket') {
    return (
      <div role="status" className="text-panel-ink flex w-[60rem] flex-col">
        <span className="bg-wicket font-display self-start px-8 py-1 text-6xl font-bold uppercase">
          Wicket
        </span>
        <div className="bg-panel flex items-center justify-between gap-6 px-8 py-5">
          <div className="flex flex-col gap-1">
            <span className="font-display text-5xl leading-none font-bold uppercase">
              {moment.name}
            </span>
            <span className="text-panel-muted text-2xl">{moment.howOut}</span>
          </div>
          <span className="font-display text-6xl font-bold">
            {moment.runs} <span className="text-panel-muted text-3xl">({moment.balls})</span>
          </span>
        </div>
        <div className="bg-panel-row flex gap-10 px-8 py-3 text-2xl">
          <span>
            4s <b>{moment.fours}</b>
          </span>
          <span>
            6s <b>{moment.sixes}</b>
          </span>
          <span>
            SR <b>{moment.strikeRate}</b>
          </span>
          {moment.fall && (
            <span>
              Fall <b>{moment.fall}</b>
            </span>
          )}
        </div>
      </div>
    );
  }
  return <PlayerCard moment={moment} match={match} />;
}

/** Who comes in or comes on: their details and career figures, the photo once they add one. */
function PlayerCard({
  moment,
  match,
}: {
  moment: Extract<Moment, { kind: 'batter' | 'bowler' }>;
  match: MatchDetails;
}) {
  const page = usePlayerPage(moment.playerId);
  const tournament = useTournamentFigures(match.tournament_id, match.id);
  const team = moment.side === 'home' ? match.home : match.away;
  const player = page.data?.player;
  const career = page.data?.career ?? null;
  const batting = moment.kind === 'batter';
  const style = batting ? player?.batting_style : player?.bowling_style;
  const line = [
    team.name,
    typeof player?.jersey_number === 'number' ? `#${player.jersey_number}` : null,
    style,
  ]
    .filter(Boolean)
    .join(' · ');
  const wanted = batting
    ? ['Runs', 'Average', 'Strike rate', 'Highest']
    : ['Wickets', 'Economy', 'Best', 'Overs'];
  const figuresOf = (
    p: Parameters<typeof battingFigures>[0] | null | undefined,
    ballsPerOver: number,
  ): Figure[] => (p ? ((batting ? battingFigures(p) : bowlingFigures(p, ballsPerOver)) ?? []) : []);
  const pick = (figures: Figure[]) =>
    wanted.flatMap((label) => figures.filter((f) => f.label === label));
  // In a tournament its own figures come first: that's what the commentators talk about.
  const inTournament = tournament.data?.players.find((p) => p.playerId === moment.playerId);
  const tournamentShown = pick(figuresOf(inTournament, match.playing_conditions.ballsPerOver ?? 6));
  const careerShown = pick(figuresOf(career, careerBallsPerOver(page.data?.appearances ?? [])));
  const shown = tournamentShown.length > 0 ? tournamentShown : careerShown;
  const tournamentName = match.tournaments?.name ?? 'the tournament';
  const initials = moment.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const today = moment.kind === 'bowler' ? moment.today : null;

  return (
    <div role="status" className="text-panel-ink flex w-[52rem] flex-col">
      <span
        className={`font-display self-start px-5 py-1 text-2xl font-bold uppercase ${
          batting ? 'bg-accent text-accent-ink' : 'bg-brand text-brand-ink'
        }`}
      >
        {batting ? 'New batter' : 'Into the attack'}
      </span>
      <div className="bg-panel flex items-center gap-7 px-7 py-6">
        <span
          aria-hidden
          className="bg-panel-row border-panel-row font-display flex size-36 shrink-0 items-center justify-center rounded-full border-8 text-5xl font-bold"
          style={team.colour ? { borderColor: team.colour } : undefined}
        >
          {initials}
        </span>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="font-display truncate text-6xl leading-none font-bold uppercase">
            {moment.name}
          </span>
          {line && <span className="text-panel-muted text-2xl">{line}</span>}
        </div>
      </div>
      {tournamentShown.length > 0 && (
        <p className="bg-panel-row font-display text-panel-muted px-7 pt-3 text-lg uppercase">
          In {tournamentName} · {inTournament!.matches} match
          {inTournament!.matches === 1 ? '' : 'es'}
        </p>
      )}
      {shown.length > 0 && (
        <div className="bg-panel-row grid grid-cols-4 gap-4 px-7 py-4">
          {shown.map((f) => (
            <div key={f.label} className="flex flex-col gap-1">
              <span className="font-display text-panel-muted text-lg uppercase">{f.label}</span>
              <span className="font-display text-5xl leading-none font-bold">{f.value}</span>
            </div>
          ))}
        </div>
      )}
      <p className="bg-panel text-panel-muted px-7 py-3 text-xl">
        {[
          today && `Today ${today}`,
          career
            ? tournamentShown.length > 0
              ? `${career.matches} match${career.matches === 1 ? '' : 'es'} on Cricoraa`
              : `Career on Cricoraa · ${career.matches} match${career.matches === 1 ? '' : 'es'}`
            : page.isPending
              ? null
              : 'First match on Cricoraa',
        ]
          .filter(Boolean)
          .join(' · ') || '\u00a0'}
      </p>
    </div>
  );
}

function Break({
  state,
  cards,
  roster,
  label,
}: {
  state: MatchState;
  cards: InningsCard[];
  roster: Roster;
  label: string;
}) {
  const card = cards.at(-1)!;
  const batters = [...card.batting]
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 3)
    .map((b): [string, string] => [b.name, `${b.runs}${b.notOut ? '*' : ''} (${b.balls})`]);
  const bowlers = [...card.bowling]
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 3)
    .map((b): [string, string] => [b.name, `${b.wickets}/${b.runs}`]);
  const chasing =
    state.innings.length === 1 ? roster[card.battingSide === 'home' ? 'away' : 'home'].name : null;
  return (
    <Panel label={label} heading="Innings break">
      <div className="bg-panel flex flex-col gap-6 px-9 py-7">
        <p className="flex items-baseline justify-between">
          <span className="font-display text-7xl leading-none font-bold uppercase">
            {card.title.replace(' innings', '')} {card.runs}/{card.wickets}
          </span>
          <span className="font-display text-panel-muted text-3xl uppercase">
            {card.overs} overs · RR {card.runRate}
          </span>
        </p>
        <div className="grid grid-cols-2 gap-12">
          <Rows title="Batting" rows={batters} />
          <Rows title="Bowling" rows={bowlers} />
        </div>
      </div>
      {chasing && (
        <p className="bg-accent text-accent-ink font-display px-9 py-4 text-4xl font-bold uppercase">
          {chasing} need {card.runs + 1} to win
        </p>
      )}
    </Panel>
  );
}

function Result({
  state,
  cards,
  roster,
  label,
}: {
  state: MatchState;
  cards: InningsCard[];
  roster: Roster;
  label: string;
}) {
  const top = topPerformers(cards, roster).map((p): [string, string] => [
    `${p.name} (${p.team})`,
    p.figure,
  ]);
  return (
    <Panel label={label} heading="Result">
      <p className="bg-accent text-accent-ink font-display px-9 py-5 text-6xl leading-none font-bold uppercase">
        {state.result ? resultText(state.result, roster) : ''}
      </p>
      <div className="bg-panel flex flex-col gap-6 px-9 py-7">
        <div className="grid grid-cols-2 gap-12">
          {cards.map((c) => (
            <p
              key={c.title}
              className="font-display flex items-baseline justify-between text-4xl font-bold uppercase"
            >
              <span>{c.title.replace(' innings', '')}</span>
              <span>
                {c.runs}/{c.wickets} <span className="text-panel-muted text-2xl">({c.overs})</span>
              </span>
            </p>
          ))}
        </div>
        {top.length > 0 && <Rows title="Top performers" rows={top} />}
      </div>
    </Panel>
  );
}

/** Before the first ball: who won the toss and both playing XIs. */
function BeforeMatch({ match, label }: { match: MatchDetails; label: string }) {
  const toss = match.toss!;
  const team = { home: match.home, away: match.away };
  const first = battingFirst(toss);
  const sides = [first, first === 'home' ? 'away' : 'home'] as const;
  return (
    <Panel label={label} heading="Before the match">
      <p className="bg-accent text-accent-ink font-display px-9 py-4 text-4xl font-bold uppercase">
        {team[toss.winner].name} won the toss and chose to {toss.choice}
      </p>
      <div className="bg-panel grid grid-cols-2 gap-12 px-9 py-7">
        {sides.map((side) => (
          <div key={side} className="flex flex-col gap-3">
            <p className="flex items-center gap-4">
              <TeamBadge team={team[side]} size="lg" />
              <span className="font-display text-5xl leading-none font-bold uppercase">
                {team[side].name}
              </span>
            </p>
            <ol className="columns-2 gap-8 text-2xl font-semibold">
              {playingXi(match.match_players, team[side].id).map((name) => (
                <li key={name} className="border-panel-row break-inside-avoid border-t py-2">
                  {name}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Panel>
  );
}
