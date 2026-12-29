import { replay, type MatchState } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { QrCode } from '../../components/QrCode';
import { commentary } from '../commentary/commentary';
import { matchContext } from '../live/match-band';
import { topPerformers } from '../live/match-side';
import { useLiveMatch } from '../live/use-live-match';
import type { MatchDetails } from '../matches/api';
import { battingFirst } from '../matches/setup';
import { partnership, playingXi, screenOf, type Moment } from '../overlay/overlay';
import { useMoment } from '../overlay/use-moment';
import { panelBallStyle } from '../scoring/describe-ball';
import { rosterOf } from '../scoring/roster';
import { playerOfMatch } from '../live/match-band';
import { scorecard, type InningsCard } from '../scoring/scorecard';
import { ballLog, resultText, scoreboard, thisOver, type Roster } from '../scoring/session';
import { feedRows, lastWicket, screenOptions, type ScreenLayout } from './screen';

/**
 * The big-screen scoreboard: a TV or projector at the ground shows the live match, readable from
 * the boundary. Everything is sized in rem and the root font follows the window width, so it
 * fills any screen. Big moments take the whole screen for a few seconds.
 */
export function ScreenPage() {
  const { matchId = '' } = useParams();
  const { search } = useLocation();
  const options = screenOptions(search);
  const live = useLiveMatch(matchId);

  useEffect(() => {
    document.documentElement.classList.add('screen');
    return () => document.documentElement.classList.remove('screen');
  }, []);
  useWakeLock();

  return (
    <div
      data-theme="broadcast"
      data-mode="light"
      className="bg-panel text-panel-ink flex h-dvh flex-col overflow-hidden font-sans antialiased"
    >
      {live.status === 'unavailable' && (
        <Message>
          This match isn’t public, so it can’t be shown on a big screen. Make it public on the match
          page, then reload.
        </Message>
      )}
      {live.status === 'ready' && live.loaded && (
        <Screen
          match={live.match}
          events={live.events}
          layout={options.layout}
          moments={options.moments}
        />
      )}
    </div>
  );
}

/** Keeps the TV's laptop from sleeping while the board is up, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const request = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock
        .request('screen')
        .then((l) => (lock = l))
        .catch(() => undefined);
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="m-auto max-w-[50rem] px-10 text-center text-[2.5rem] leading-tight font-semibold">
      {children}
    </p>
  );
}

function Screen({
  match,
  events,
  layout,
  moments,
}: {
  match: MatchDetails;
  events: MatchEvent[];
  layout: ScreenLayout;
  moments: boolean;
}) {
  const conditions = useMemo(
    () => parsePlayingConditions(match.playing_conditions),
    [match.playing_conditions],
  );
  const roster = useMemo(() => rosterOf(match), [match]);
  const state = useMemo(() => {
    const r = replay(conditions, events);
    return r.ok ? r.value : null;
  }, [conditions, events]);
  const cards = useMemo(() => scorecard(conditions, events, roster), [conditions, events, roster]);
  const moment = useMoment(conditions, events, roster);
  const label = match.tournament_id
    ? matchContext({
        tournamentId: match.tournament_id,
        tournament: match.tournaments,
        userId: null,
      }).label
    : conditions.name;
  const link = `${window.location.origin}/m/${match.id}`;
  const screen = screenOf(state);
  // The big screen takes fours, sixes, milestones and wickets; player cards are for the stream.
  const takeover =
    moments && moment && (moment.kind === 'banner' || moment.kind === 'wicket') ? moment : null;

  return (
    <>
      <div className="bg-brand text-brand-ink flex items-center justify-between gap-6 px-10 py-3.5">
        <span className="font-display truncate text-[1.9rem] font-bold uppercase">{label}</span>
        {screen === 'live' && (
          <span className="bg-wicket font-display px-3.5 py-1 text-[1.6rem] font-extrabold text-brand-ink uppercase">
            Live
          </span>
        )}
      </div>
      {!state || screen === 'waiting' ? (
        <Waiting match={match} link={link} />
      ) : takeover ? (
        <Takeover moment={takeover} state={state} roster={roster} />
      ) : screen === 'break' || screen === 'result' ? (
        <Summary state={state} cards={cards} roster={roster} link={link} />
      ) : layout === 'feed' ? (
        <Feed state={state} cards={cards} events={events} roster={roster} link={link} />
      ) : (
        <Board state={state} cards={cards} events={events} roster={roster} link={link} />
      )}
    </>
  );
}

function names(roster: Roster): Record<string, string> {
  return Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
}

/** The big score: the side batting, runs/wickets, overs and the chase. */
function BigScore({
  state,
  cards,
  roster,
  size,
}: {
  state: MatchState;
  cards: InningsCard[];
  roster: Roster;
  size: 'board' | 'feed';
}) {
  const board = scoreboard(state)!;
  const first = state.innings.length > 1 ? cards[0] : null;
  const big = size === 'board';
  return (
    <div className="flex flex-col justify-center gap-2.5">
      {first && (
        <span className="font-display text-panel-muted text-[1.6rem] font-semibold uppercase">
          {first.title.replace(' innings', '')} {first.runs}/{first.wickets} ({first.overs})
        </span>
      )}
      <span
        className={`font-display leading-none font-extrabold uppercase ${big ? 'text-[3.4rem]' : 'text-[2.75rem]'}`}
      >
        {roster[board.battingSide].name}
      </span>
      <span className="flex items-baseline gap-6">
        <span
          className={`font-display leading-[0.9] font-extrabold ${big ? 'text-[12.5rem]' : 'text-[9.4rem]'}`}
        >
          {board.runs}/{board.wickets}
        </span>
        <span className="font-display text-panel-muted text-[3rem] font-bold uppercase">
          {board.overs} ov
        </span>
      </span>
      <div className="bg-accent text-accent-ink font-display mt-2 flex items-baseline justify-between gap-6 px-5 py-2.5 uppercase">
        {board.chase ? (
          <>
            <span className={`font-extrabold ${big ? 'text-[3.25rem]' : 'text-[2.5rem]'}`}>
              Need {board.chase.need}
              {board.chase.ballsLeft !== null && ` off ${board.chase.ballsLeft}`}
            </span>
            <span className="text-[1.9rem] font-bold">RRR {board.chase.requiredRate}</span>
          </>
        ) : (
          <span className={`font-extrabold ${big ? 'text-[3.25rem]' : 'text-[2.5rem]'}`}>
            Run rate {board.runRate}
          </span>
        )}
      </div>
    </div>
  );
}

/** Both batters and the bowler, as on a scoreboard at the ground. */
function AtTheCrease({
  state,
  cards,
  roster,
  size,
}: {
  state: MatchState;
  cards: InningsCard[];
  roster: Roster;
  size: 'board' | 'feed';
}) {
  const inn = state.innings.at(-1)!;
  const who = names(roster);
  const bowler = cards.at(-1)?.bowling.find((b) => b.playerId === inn.bowlerId);
  const big = size === 'board';
  const batter = (id: string | null, striker: boolean) =>
    id && (
      <p
        key={id}
        className={`m-0 flex justify-between gap-6 font-bold ${big ? 'text-[2.4rem]' : 'text-[1.9rem]'}`}
      >
        <span className="truncate">
          {who[id] ?? 'Batter'}
          {striker && <span className="text-accent"> ●</span>}
        </span>
        <span className="shrink-0">
          {inn.batters[id]?.runs ?? 0}{' '}
          <span className="text-panel-muted text-[0.75em]">({inn.batters[id]?.balls ?? 0})</span>
        </span>
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      {big && <Caption>Batting</Caption>}
      {batter(inn.strikerId, true)}
      {batter(inn.nonStrikerId, false)}
      {bowler && (
        <>
          {big && (
            <div className="border-panel-muted/30 mt-2 border-t-2 pt-3">
              <Caption>Bowling</Caption>
            </div>
          )}
          <p
            className={`m-0 flex justify-between gap-6 font-bold ${big ? 'text-[2.1rem]' : 'text-panel-muted text-[1.6rem]'}`}
          >
            <span className="truncate">{bowler.name}</span>
            <span className="shrink-0">
              {bowler.overs}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}
            </span>
          </p>
        </>
      )}
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return (
    <span className="font-display text-panel-muted text-[1.4rem] font-semibold uppercase">
      {children}
    </span>
  );
}

function Ball({ label, size }: { label: string; size: 'board' | 'feed' }) {
  return (
    <span
      className={`font-display flex shrink-0 items-center justify-center justify-self-start rounded-full border-[3px] font-extrabold ${panelBallStyle(label)} ${
        // A long label ("nb+1b") stretches the circle into a pill rather than spilling out.
        size === 'board' ? 'h-14 min-w-14 px-2 text-[1.6rem]' : 'h-11 min-w-11 px-1.5 text-[1.3rem]'
      }`}
    >
      {label}
    </span>
  );
}

function Footer({
  cards,
  link,
  children,
}: {
  cards: InningsCard[];
  link: string;
  children?: ReactNode;
}) {
  const out = lastWicket(cards);
  return (
    <div className="border-panel-muted/30 flex items-center justify-between gap-6 border-t-2 px-10 py-3.5">
      <p className="text-panel-muted m-0 min-w-0 text-[1.5rem]">
        {children ??
          (out && (
            <>
              <span className="font-display text-panel-wicket font-bold uppercase">
                Last wicket
              </span>{' '}
              {out.name} {out.score} · {out.howOut} · {out.fall}
            </>
          ))}
      </p>
      <ScanHere link={link} />
    </div>
  );
}

function ScanHere({ link }: { link: string }) {
  return (
    <span className="flex shrink-0 items-center gap-3.5">
      <span className="text-panel-muted text-right text-[1.1rem] leading-tight">
        Full scorecard
        <br />
        <b className="text-panel-ink">Scan with your phone</b>
      </span>
      <QrCode value={link} label="QR code for this match’s live page" className="size-[5rem] p-1" />
      <span className="bg-surface text-ink font-display px-2.5 py-1 text-[1rem] font-extrabold uppercase">
        Scored on Cricoraa
      </span>
    </span>
  );
}

type BoardProps = {
  state: MatchState;
  cards: InningsCard[];
  events: MatchEvent[];
  roster: Roster;
  link: string;
};

function Board({ state, cards, events, roster, link }: BoardProps) {
  const over = thisOver(state, ballLog(state.conditions, events));
  const stand = partnership(state.conditions, events, roster);
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center px-10 py-6">
          <BigScore state={state} cards={cards} roster={roster} size="board" />
        </div>
        <div className="bg-panel-row flex flex-col justify-center gap-5 px-10 py-6">
          <AtTheCrease state={state} cards={cards} roster={roster} size="board" />
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-[6.75rem]">
              <Caption>This over</Caption>
            </span>
            {over.map((b, i) => (
              <Ball key={i} label={b.label} size="board" />
            ))}
          </div>
          {stand && (stand.runs > 0 || stand.balls > 0) && (
            <p className="font-display m-0 text-[1.75rem] font-bold uppercase">
              <span className="text-panel-muted">Partnership</span> {stand.runs} ({stand.balls})
            </p>
          )}
        </div>
      </div>
      <Footer cards={cards} link={link} />
    </>
  );
}

function Feed({ state, cards, events, roster, link }: BoardProps) {
  const rows = feedRows(
    commentary(state.conditions, events, roster),
    ballLog(state.conditions, events),
    6,
  );
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div className="flex min-h-0 flex-col justify-center gap-4 px-9 py-4">
          <BigScore state={state} cards={cards} roster={roster} size="feed" />
          <AtTheCrease state={state} cards={cards} roster={roster} size="feed" />
        </div>
        <section
          aria-label="Ball by ball"
          className="bg-panel-row flex min-h-0 flex-col gap-3 px-8 py-5"
        >
          <span className="font-display text-accent text-[1.6rem] font-bold uppercase">
            Ball by ball
          </span>
          {/* A TV never scrolls: when long lines wrap, the oldest balls are cut off at the bottom. */}
          <ol className="m-0 flex min-h-0 list-none flex-col gap-2.5 overflow-hidden p-0">
            {rows.map((row) => (
              <li
                key={row.id}
                className="border-panel-muted/30 grid grid-cols-[4rem_5rem_minmax(0,1fr)] items-center gap-3.5 border-t pt-2"
              >
                <span className="font-display text-panel-muted text-[1.5rem] font-bold">
                  {row.over}
                </span>
                <Ball label={row.label} size="feed" />
                <span className="line-clamp-2 text-[1.4rem] leading-snug">{row.text}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <Footer cards={cards} link={link} />
    </>
  );
}

/** Before the first ball: the teams, the toss and the XIs, and the code to follow along. */
function Waiting({ match, link }: { match: MatchDetails; link: string }) {
  const toss = match.toss;
  const team = { home: match.home, away: match.away };
  const sides = toss
    ? ([battingFirst(toss), battingFirst(toss) === 'home' ? 'away' : 'home'] as const)
    : (['home', 'away'] as const);
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-6 px-10 py-6">
        {toss ? (
          <p className="bg-accent text-accent-ink font-display m-0 self-start px-5 py-2.5 text-[2.5rem] font-extrabold uppercase">
            {team[toss.winner].name} won the toss and chose to {toss.choice}
          </p>
        ) : (
          <p className="font-display m-0 text-[2.5rem] font-extrabold uppercase">
            Waiting for the toss
          </p>
        )}
        <div className="grid grid-cols-2 gap-12">
          {sides.map((side) => (
            <div key={side} className="flex flex-col gap-3">
              <span className="font-display text-[3.4rem] leading-none font-extrabold uppercase">
                {team[side].name}
              </span>
              <ol className="m-0 list-none columns-2 gap-8 p-0 text-[1.6rem] font-semibold">
                {playingXi(match.match_players, team[side].id).map((name) => (
                  <li
                    key={name}
                    className="border-panel-muted/30 break-inside-avoid border-t py-1.5"
                  >
                    {name}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
      <Footer cards={[]} link={link}>
        Waiting for the first ball
      </Footer>
    </>
  );
}

/** Between innings and at the end: the totals, the best figures and what comes next. */
function Summary({
  state,
  cards,
  roster,
  link,
}: {
  state: MatchState;
  cards: InningsCard[];
  roster: Roster;
  link: string;
}) {
  const card = cards.at(-1)!;
  const chasing =
    !state.result && state.innings.length === 1
      ? `${roster[card.battingSide === 'home' ? 'away' : 'home'].name} need ${card.runs + 1} to win`
      : null;
  const top = topPerformers(cards, roster);
  const award = playerOfMatch(state, roster);
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-7 px-10 py-6">
        <span className="font-display text-panel-muted text-[2rem] font-bold uppercase">
          {state.result ? 'Result' : 'Innings break'}
        </span>
        {state.result && (
          <p className="bg-accent text-accent-ink font-display m-0 self-start px-5 py-2.5 text-[3.4rem] leading-none font-extrabold uppercase">
            {resultText(state.result, roster)}
          </p>
        )}
        {award && (
          <p className="font-display m-0 text-[2.4rem] font-bold uppercase">
            <span className="text-accent">Player of the match</span> {award.name}{' '}
            <span className="text-panel-muted">({award.team})</span>
          </p>
        )}
        <div className="grid grid-cols-2 gap-12">
          {cards.map((c) => (
            <p
              key={c.title}
              className="font-display m-0 flex items-baseline justify-between text-[3.4rem] font-extrabold uppercase"
            >
              <span className="truncate">{c.title.replace(' innings', '')}</span>
              <span className="shrink-0">
                {c.runs}/{c.wickets}{' '}
                <span className="text-panel-muted text-[2rem]">({c.overs})</span>
              </span>
            </p>
          ))}
        </div>
        {top.length > 0 && (
          <div className="grid grid-cols-2 gap-x-12 gap-y-2">
            {top.map((p) => (
              <p
                key={`${p.id}-${p.figure}`}
                className="border-panel-muted/30 m-0 flex justify-between gap-6 border-t py-2 text-[1.9rem] font-semibold"
              >
                <span className="truncate">
                  {p.name} <span className="text-panel-muted">({p.team})</span>
                </span>
                <span className="shrink-0">{p.figure}</span>
              </p>
            ))}
          </div>
        )}
        {chasing && (
          <p className="bg-accent text-accent-ink font-display m-0 self-start px-5 py-2.5 text-[2.75rem] font-extrabold uppercase">
            {chasing}
          </p>
        )}
      </div>
      <Footer cards={[]} link={link}>
        {state.result ? 'Thanks for watching' : 'Back after the break'}
      </Footer>
    </>
  );
}

/** A four, six, milestone or wicket fills the screen for a few seconds. */
function Takeover({
  moment,
  state,
  roster,
}: {
  moment: Moment;
  state: MatchState;
  roster: Roster;
}) {
  const board = scoreboard(state);
  const look =
    moment.kind === 'wicket'
      ? 'bg-wicket text-brand-ink'
      : moment.kind === 'banner' && moment.title === 'Six'
        ? 'bg-six text-brand-ink'
        : moment.kind === 'banner' && moment.title === 'Four'
          ? 'bg-brand text-brand-ink'
          : 'bg-accent text-accent-ink';
  const title = moment.kind === 'wicket' ? 'Wicket!' : moment.kind === 'banner' ? moment.title : '';
  const big = title.length <= 8;
  return (
    <div role="status" className={`flex flex-1 flex-col ${look}`}>
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-10 text-center">
        <span
          className={`font-display motion-safe:animate-overlay-in leading-[0.85] font-extrabold uppercase ${
            big ? 'text-[20rem]' : 'text-[8rem]'
          }`}
        >
          {moment.kind === 'banner' && (title === 'Six' || title === 'Four') ? `${title}!` : title}
        </span>
        {moment.kind === 'wicket' ? (
          <>
            <span className="font-display text-[4rem] font-extrabold uppercase">
              {moment.name} {moment.runs} ({moment.balls})
            </span>
            <span className="text-[2.5rem] font-semibold">{moment.howOut}</span>
          </>
        ) : (
          moment.kind === 'banner' &&
          moment.detail && (
            <span className="font-display text-[4rem] font-extrabold uppercase">
              {moment.detail}
            </span>
          )
        )}
      </div>
      {board && (
        <div className="bg-panel text-panel-ink flex items-center justify-between gap-6 px-10 py-4">
          <span className="font-display text-[2.5rem] font-extrabold uppercase">
            {roster[board.battingSide].name} {board.runs}/{board.wickets}{' '}
            <span className="text-panel-muted text-[1.9rem]">{board.overs} ov</span>
          </span>
          {board.chase && (
            <span className="bg-accent text-accent-ink font-display px-4 py-1 text-[2.1rem] font-extrabold uppercase">
              Need {board.chase.need}
              {board.chase.ballsLeft !== null && ` off ${board.chase.ballsLeft}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
