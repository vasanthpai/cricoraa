import { applyEvent, type MatchState } from '@cricoraa/engine';
import type { BallEvent, DismissalKind, MatchEvent, TeamSide } from '@cricoraa/schema';
import { useMemo, useState, type ReactNode } from 'react';
import { PlayerOfMatchCard } from './PlayerOfMatchCard';
import { TieSheet } from './TieSheet';
import { Link, useParams } from 'react-router';
import {
  ballEvent,
  ballFeedback,
  ballLog,
  batterChoices,
  bowlerChangeEvent,
  bowlerChoices,
  extraBallEvent,
  extraFeedback,
  lastEventLabel,
  nextStep,
  inningsAim,
  openersProblem,
  penaltyEvent,
  dismissalOptions,
  dismissalText,
  EITHER_BATTER,
  NEEDS_FIELDER,
  resultText,
  retireEvent,
  swapStrikeEvent,
  wicketEvent,
  wicketFeedback,
  type Delivery,
  type WicketChoice,
  type Choice,
  type ExtraChoice,
  type Names,
  type Roster,
  extraOptions,
} from './session';
import { EditBall } from './EditBall';
import { HOLDER } from './sync-status';
import { InterruptionSheet } from './InterruptionSheet';
import { Header } from './ScoreHeader';
import { canEndAllOut } from './interruptions';
import { ScoringGate } from './ScoringGate';
import { SyncStatusLine } from './SyncStatusLine';
import { ShareLiveLink } from '../live/ShareLiveLink';
import { ShareSummary } from '../summary/ShareSummary';
import { setSunlight, useScorerTheme, useSunlight } from '../../lib/theme';
import { useSyncState } from '../../lib/sync-client';
import { ScorecardView } from './ScorecardView';
import { Celebration } from '../commentary/Celebration';
import { commentary } from '../commentary/commentary';
import { scoringChanges } from '../matches/change-history';
import { reportError } from '../../lib/telemetry';
import { useScoringTelemetry } from './use-scoring-telemetry';
import { scorecard } from './scorecard';
import { useScoringSession, type ScoringSession } from './use-scoring';
import { TournamentChaseNeed } from '../tournaments/WhatTheyNeed';

export function ScoringScreen() {
  const { matchId = '' } = useParams();
  useScorerTheme();
  return (
    <ScoringGate matchId={matchId}>
      {(continuing) => <ScoringSessionView matchId={matchId} continuing={continuing} />}
    </ScoringGate>
  );
}

function ScoringSessionView({ matchId, continuing }: { matchId: string; continuing: boolean }) {
  const { session, loading, failed } = useScoringSession(matchId, continuing);

  if (loading) return <p className="text-ink-muted p-6">Loading match…</p>;
  if (failed || !session) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <p role="alert" className="text-wicket">
          Couldn’t load this match. Open it once with a connection; after that it works offline.
        </p>
        <Link to="/" className="text-brand font-semibold">
          Back home
        </Link>
      </main>
    );
  }
  return <Scorer session={session} />;
}

function Scorer({ session }: { session: ScoringSession }) {
  const { state, events, names, roster, match } = session;
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showCard, setShowCard] = useState(false);
  const syncState = useSyncState(match.id);
  useScoringTelemetry(state);
  const comms = useMemo(
    () => commentary(state.conditions, events, roster),
    [state.conditions, events, roster],
  );
  const [editing, setEditing] = useState<number | null>(null);
  const [interrupting, setInterrupting] = useState(false);
  // A sheet away from the pads: a bowler change during the over, or (between overs) a
  // retirement or penalty runs, which are otherwise on the ball pad (#87).
  const [aside, setAside] = useState<'changeBowler' | 'retire' | 'penalty' | null>(null);
  const step = nextStep(state, session.battingFirst);
  const log = useMemo(() => ballLog(state.conditions, events), [state.conditions, events]);
  const interrupted = (interrupting || aside !== null) && step.kind !== 'finished';
  const undoLabel = lastEventLabel(events, names);

  const record = async (event: MatchEvent, message: string | null = null) => {
    const problem = await session.record(event);
    // The pads only offer what the rules allow, so a refusal here is a bug worth knowing about.
    if (problem)
      reportError(`Scoring refused: ${problem}`, { where: 'scoring', matchId: match.id });
    setError(problem);
    setFeedback(problem ? null : message);
  };

  // Another phone took scoring over: this one can't add balls any more.
  if (syncState?.kind === 'lockHeld') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">Scoring moved to {HOLDER[syncState.holder]}</h1>
        <p>
          {syncState.holder === 'support'
            ? 'They are correcting it, as you asked. Open scoring again when they have finished.'
            : 'This phone can’t score this match any more.'}
        </p>
        {syncState.pending > 0 && (
          <p role="alert" className="text-wicket font-semibold">
            {syncState.pending === 1
              ? '1 ball scored here wasn’t sent and can’t be added.'
              : `${syncState.pending} balls scored here weren’t sent and can’t be added.`}
          </p>
        )}
        <Link to={`/matches/${match.id}`} className="text-brand font-semibold">
          ← Back to the match
        </Link>
      </main>
    );
  }

  if (editing !== null) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4">
        <EditBall
          session={session}
          index={editing}
          onClose={() => setEditing(null)}
          onSave={async (correction, ball) => {
            const problem = await session.record(correction);
            if (problem) return problem;
            setEditing(null);
            setError(null);
            setFeedback(`Ball ${ball} changed`);
            return null;
          }}
        />
      </main>
    );
  }

  if (showCard) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-muted">
            {roster.home.name} v {roster.away.name}
          </span>
          <button
            type="button"
            onClick={() => setShowCard(false)}
            className="bg-brand text-brand-ink rounded-button px-4 py-2 font-semibold"
          >
            Back to scoring
          </button>
        </div>
        {feedback && (
          <p className="text-ink-muted text-sm" aria-live="polite">
            {feedback}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <ShareSummary match={match} events={events} result={state.result} />
          {match.visibility === 'public' && (
            <ShareLiveLink
              matchId={match.id}
              text={`${roster.home.name} v ${roster.away.name}, live`}
            />
          )}
        </div>
        <ScorecardView
          cards={scorecard(state.conditions, events, roster)}
          onEditBall={setEditing}
          match={match}
          commentary={comms}
          changes={scoringChanges(state.conditions, events, roster)}
        />
        <Celebration lines={comms} />
      </main>
    );
  }

  return (
    // The event count lets the robot scorer (e2e/robot) wait for each tap to be saved.
    <main className="mx-auto flex min-h-dvh max-w-md flex-col" data-event-count={events.length}>
      <div className="bg-surface border-line flex items-center justify-between gap-2 border-b px-4 py-1 text-sm">
        <Link to={`/matches/${match.id}`} className="text-brand font-semibold">
          ← Match
        </Link>
        <span className="text-ink-muted truncate">
          {roster.home.name} v {roster.away.name}
        </span>
        <span className="flex items-center gap-1">
          <SunlightToggle />
          <button
            type="button"
            onClick={() => setShowCard(true)}
            className="text-brand min-h-11 font-semibold"
          >
            Scorecard
          </button>
        </span>
      </div>

      <SyncStatusLine matchId={match.id} onAdoptServer={session.adoptServerScoring} />
      <Celebration lines={comms} />

      <Header state={state} names={names} roster={roster} log={log} />
      {step.kind === 'openers' && (
        <TournamentChaseNeed tournamentId={match.tournament_id} matchId={match.id} state={state} />
      )}

      {(error || session.replayError) && (
        <p role="alert" className="text-wicket mx-4 mt-2 text-sm font-semibold">
          {error ?? session.replayError}
        </p>
      )}

      <div className="flex flex-1 flex-col justify-end gap-3 p-4">
        {aside === 'changeBowler' && step.kind === 'ball' && (
          <ChangeBowler
            state={state}
            roster={roster}
            names={names}
            onDone={() => setAside(null)}
            onPick={(event, message) => void record(event, message)}
          />
        )}
        {aside === 'retire' && (
          <RetireSheet
            state={state}
            names={names}
            onDone={() => setAside(null)}
            onRetire={(playerId, kind) =>
              void record(retireEvent(playerId, kind), `${names[playerId]} retired ${kind}`)
            }
          />
        )}
        {aside === 'penalty' && (
          <ExtraSheet
            kind="penalty"
            state={state}
            roster={roster}
            onDone={() => setAside(null)}
            onExtra={() => undefined}
            onPenalty={(side, runs) =>
              void record(penaltyEvent(side, runs), `${runs} penalty runs to ${roster[side].name}`)
            }
          />
        )}
        {interrupting && aside === null && step.kind !== 'finished' && (
          <InterruptionSheet
            state={state}
            roster={roster}
            onEvent={(event, message) => void record(event, message)}
            onDone={() => setInterrupting(false)}
          />
        )}
        {!interrupted && step.kind === 'ball' && (
          <BallPad
            state={state}
            roster={roster}
            onRuns={(runs, boundary) => {
              const event = ballEvent(state, runs, boundary);
              void record(event, ballFeedback(event, names));
            }}
            onExtra={(choice) => {
              const event = extraBallEvent(state, choice);
              void record(event, extraFeedback(event, state.conditions, names));
            }}
            onPenalty={(side, runs) =>
              void record(penaltyEvent(side, runs), `${runs} penalty runs to ${roster[side].name}`)
            }
            names={names}
            onEvent={(event, message) => void record(event, message)}
          />
        )}
        {!interrupted && step.kind === 'bowler' && (
          <>
            <PlayerPicker
              title="Who bowls the next over?"
              choices={bowlerChoices(state, roster[bowlingSide(state)].players)}
              onPick={(id) => void record(bowlerChangeEvent(state, id), `${names[id]} to bowl`)}
            />
            <OffPad onAside={setAside} />
          </>
        )}
        {!interrupted && step.kind === 'batter' && (
          <>
            <PlayerPicker
              title="Who comes in to bat?"
              choices={batterChoices(state, roster[state.innings.at(-1)!.battingSide].players)}
              onPick={(id) => void record({ type: 'batterIn', playerId: id }, `${names[id]} in`)}
            />
            <OffPad onAside={setAside} />
            {canEndAllOut(state) && (
              <button
                type="button"
                onClick={() =>
                  void record({ type: 'inningsEnd', reason: 'allOut' }, 'All out: innings over')
                }
                className="border-wicket text-wicket rounded-button min-h-14 border-2 px-4 font-semibold"
              >
                Nobody can come in: all out
              </button>
            )}
          </>
        )}
        {!interrupted && step.kind === 'tie' && (
          <TieSheet
            roster={roster}
            again={(state.innings.at(-1)?.superOver ?? null) !== null}
            onDecide={(event, message) => void record(event, message)}
          />
        )}
        {!interrupted && step.kind === 'openers' && (
          <OpenersPicker
            key={state.innings.length}
            state={state}
            battingSide={step.battingSide}
            session={session}
            onStart={(event) => void record(event, 'Play!')}
          />
        )}
        {step.kind === 'finished' && (
          <div className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4 text-center">
            <p className="text-score text-xl font-bold">{resultText(step.result, roster)}</p>
            {state.result !== null && (
              <PlayerOfMatchCard
                state={state}
                events={events}
                roster={roster}
                tournamentId={match.tournament_id}
                onPick={(event, message) => void record(event, message)}
              />
            )}
            <ShareSummary
              match={match}
              events={events}
              result={step.result}
              className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold"
            />
            <Link to={`/matches/${match.id}`} className="text-brand font-semibold">
              Back to the match
            </Link>
          </div>
        )}

        {!interrupted && step.kind !== 'finished' && (
          <div className="flex flex-wrap gap-x-6">
            {step.kind === 'ball' && (
              <button
                type="button"
                onClick={() => setAside('changeBowler')}
                className="text-ink-muted min-h-11 text-sm font-semibold"
              >
                Change bowler
              </button>
            )}
            <button
              type="button"
              onClick={() => setInterrupting(true)}
              className="text-ink-muted min-h-11 text-sm font-semibold"
            >
              Rain or end the match
            </button>
          </div>
        )}
        <div className="flex min-h-12 items-center justify-between gap-3">
          <p className="text-ink-muted text-sm" aria-live="polite">
            {feedback}
          </p>
          <button
            type="button"
            disabled={!undoLabel}
            onClick={() => {
              setInterrupting(false);
              setAside(null);
              void record({ type: 'undo' }, `Undone: ${undoLabel}`);
            }}
            className="border-line rounded-button text-ink shrink-0 border px-4 py-3 text-sm font-semibold disabled:opacity-40"
          >
            ↶ Undo{undoLabel ? ` ${undoLabel}` : ''}
          </button>
        </div>
      </div>
    </main>
  );
}

const bowlingSide = (state: MatchState): TeamSide =>
  state.innings.at(-1)!.battingSide === 'home' ? 'away' : 'home';

/**
 * What can happen while the screen asks for the next bowler or batter: an injury, or the umpire's
 * penalty. Otherwise both are on the ball pad.
 */
function OffPad({ onAside }: { onAside: (sheet: 'retire' | 'penalty') => void }) {
  const button = 'bg-surface border-line rounded-button min-h-12 border font-semibold';
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => onAside('retire')} className={button}>
        Retire batter
      </button>
      <button type="button" onClick={() => onAside('penalty')} className={button}>
        Penalty runs
      </button>
    </div>
  );
}

/**
 * The bowler is hurt or suspended during an over, or the scorer picked the wrong name before the
 * first ball. Whoever finishes someone else's over can't bowl the next one (Law 17.6).
 */
function ChangeBowler({
  state,
  roster,
  names,
  onDone,
  onPick,
}: {
  state: MatchState;
  roster: Roster;
  names: Names;
  onDone: () => void;
  onPick: (event: MatchEvent, message: string) => void;
}) {
  const inn = state.innings.at(-1)!;
  const current = inn.bowlerId;
  const started = (inn.thisOverBowlerIds ?? []).length > 0;
  const choices = bowlerChoices(state, roster[bowlingSide(state)].players).filter(
    (choice) => choice.player.id !== current,
  );
  return (
    <section aria-label="Change bowler" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Change bowler</h2>
        <button type="button" onClick={onDone} className="text-brand font-semibold">
          Cancel
        </button>
      </div>
      <p className="text-ink-muted text-sm">
        {started
          ? `${current ? names[current] : 'The bowler'} can’t finish the over. The new bowler bowls the rest of it, then neither can bowl the next over.`
          : 'Picked the wrong bowler? Choose who is really bowling this over.'}
      </p>
      <PlayerPicker
        title={started ? 'Who finishes the over?' : 'Who bowls this over?'}
        choices={choices}
        onPick={(id) => {
          onPick(
            bowlerChangeEvent(state, id),
            started ? `${names[id]} finishes the over` : `${names[id]} to bowl`,
          );
          onDone();
        }}
      />
    </section>
  );
}

/** Fours and sixes stand out on the pad, in the same colours as in this over. */
const PAD_TONE = {
  plain: 'border-line border',
  four: 'border-boundary text-boundary border-2',
  six: 'border-six text-six border-2',
} as const;

function PadButton({
  children,
  onClick,
  label,
  tone = 'plain',
}: {
  children: ReactNode;
  onClick: () => void;
  label?: string;
  tone?: keyof typeof PAD_TONE;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`bg-surface rounded-button font-score min-h-16 text-3xl font-bold active:opacity-70 ${PAD_TONE[tone]}`}
    >
      {children}
    </button>
  );
}

type ExtraKind = ExtraChoice['kind'] | 'penalty';

const EXTRA_TITLES: Record<ExtraKind, string> = {
  wide: 'Wide',
  noBall: 'No-ball',
  bye: 'Byes',
  legBye: 'Leg byes',
  penalty: 'Penalty runs',
};

const EXTRA_BUTTONS: Record<ExtraChoice['kind'], string> = {
  wide: 'Wide',
  noBall: 'No-ball',
  bye: 'Bye',
  legBye: 'Leg bye',
};

/** Runs, extras and (in 3.6) the wicket: the scorer's main pad. */
export function BallPad({
  state,
  roster,
  onRuns,
  onExtra,
  onPenalty,
  names,
  onEvent,
  editing = false,
}: {
  state: MatchState;
  roster: ScoringSession['roster'];
  onRuns: (runs: number, boundary: boolean) => void;
  onExtra: (choice: ExtraChoice) => void;
  onPenalty: (side: TeamSide, runs: number) => void;
  names: Names;
  onEvent: (event: MatchEvent, message: string) => void;
  /** Editing an earlier ball: only ways to score a ball, no penalties, retirements or swaps. */
  editing?: boolean;
}) {
  const [extra, setExtra] = useState<ExtraKind | 'wicket' | 'retire' | null>(null);
  const inn = state.innings.at(-1)!;

  if (extra === 'wicket') {
    return (
      <WicketSheet
        state={state}
        roster={roster}
        names={names}
        onDone={() => setExtra(null)}
        onOut={(event) => onEvent(event, wicketFeedback(event, names))}
      />
    );
  }
  if (extra === 'retire') {
    return (
      <RetireSheet
        state={state}
        names={names}
        onDone={() => setExtra(null)}
        onRetire={(playerId, kind) =>
          onEvent(retireEvent(playerId, kind), `${names[playerId]} retired ${kind}`)
        }
      />
    );
  }
  if (extra) {
    return (
      <ExtraSheet
        kind={extra}
        state={state}
        roster={roster}
        onDone={() => setExtra(null)}
        onExtra={onExtra}
        onPenalty={onPenalty}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {inn.freeHit && (
        <p className="border-extra text-extra rounded-button border-2 py-2 text-center text-lg font-bold">
          FREE HIT
        </p>
      )}
      <RunPad
        onRuns={onRuns}
        onPenalty={editing ? undefined : () => setExtra('penalty')}
        onRetire={editing ? undefined : () => setExtra('retire')}
        onSwap={
          !editing && inn.nonStrikerId
            ? () => onEvent(swapStrikeEvent(), 'Strike swapped')
            : undefined
        }
      />
      <div className="grid grid-cols-4 gap-2" aria-label="Extras">
        {(['wide', 'noBall', 'bye', 'legBye'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setExtra(kind)}
            className="border-extra text-extra rounded-button font-display min-h-14 border-2 text-base font-bold"
          >
            {EXTRA_BUTTONS[kind]}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setExtra('wicket')}
        className="bg-wicket text-surface rounded-button cut font-display min-h-16 text-2xl font-extrabold tracking-[0.14em]"
      >
        WICKET
      </button>
    </div>
  );
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; disabled?: string | null }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold">{label}</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            disabled={Boolean(option.disabled)}
            title={option.disabled ?? undefined}
            onClick={() => onChange(option.value)}
            className={`rounded-button flex min-h-12 flex-col items-center justify-center border px-1 text-sm font-semibold disabled:opacity-40 ${
              value === option.value
                ? 'border-brand bg-brand text-brand-ink'
                : 'border-line bg-surface'
            }`}
          >
            {option.label}
            {option.disabled && <span className="text-xs font-normal">{option.disabled}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How out, on which delivery, by whom: then one OUT button that reads like the scorecard. */
function WicketSheet({
  state,
  roster,
  names,
  onDone,
  onOut,
}: {
  state: MatchState;
  roster: ScoringSession['roster'];
  names: Names;
  onDone: () => void;
  onOut: (event: BallEvent) => void;
}) {
  const inn = state.innings.at(-1)!;
  const fielding: TeamSide = inn.battingSide === 'home' ? 'away' : 'home';
  const [delivery, setDelivery] = useState<Delivery>('legal');
  const [kind, setKind] = useState<DismissalKind | null>(null);
  const [playerOutId, setPlayerOutId] = useState<string>(inn.strikerId!);
  const [fielderId, setFielderId] = useState<string | null>(null);
  const [runs, setRuns] = useState(0);
  const [runsFrom, setRunsFrom] = useState<'bat' | 'bye' | 'legBye'>('bat');
  const [crossed, setCrossed] = useState(false);
  const options = dismissalOptions(state, delivery);

  const pickKind = (next: DismissalKind) => {
    setKind(next);
    setPlayerOutId(inn.strikerId!);
    setRuns(0);
    setRunsFrom('bat');
    setCrossed(false);
    setFielderId(next === 'stumped' ? (roster[fielding].keeperId ?? null) : null);
  };

  const choice: WicketChoice | null = kind
    ? {
        kind,
        delivery,
        playerOutId,
        fielderId: fielderId ?? undefined,
        runs: EITHER_BATTER.has(kind) ? runs : 0,
        runsFrom: delivery === 'wide' ? undefined : runsFrom,
        crossed: EITHER_BATTER.has(kind) ? crossed : undefined,
      }
    : null;
  const event = choice ? wicketEvent(state, choice) : null;
  const trial = event ? applyEvent(state, event) : null;
  const problem = trial && !trial.ok ? trial.error.message : null;
  const batters = [inn.strikerId, inn.nonStrikerId].filter((id): id is string => id !== null);

  return (
    <section aria-label="Wicket" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-wicket text-lg font-bold">Wicket</h2>
        <button type="button" onClick={onDone} className="text-brand font-semibold">
          Cancel
        </button>
      </div>
      <Segmented
        label="The delivery"
        value={delivery}
        onChange={(next) => {
          setDelivery(next);
          setKind(null);
        }}
        options={[
          { value: 'legal', label: inn.freeHit ? 'Free hit' : 'Legal' },
          { value: 'wide', label: 'Wide' },
          { value: 'noBall', label: 'No-ball' },
        ]}
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold">How out?</p>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="How out?">
          {options.map((option) => (
            <button
              key={option.kind}
              type="button"
              role="radio"
              aria-checked={kind === option.kind}
              disabled={option.reason !== null}
              onClick={() => pickKind(option.kind)}
              className={`rounded-button flex min-h-14 flex-col items-center justify-center border px-1 text-sm font-semibold disabled:opacity-40 ${
                kind === option.kind
                  ? 'border-wicket bg-wicket text-surface'
                  : 'border-line bg-surface'
              }`}
            >
              {option.label}
              {option.reason && <span className="text-xs font-normal">{option.reason}</span>}
            </button>
          ))}
        </div>
      </div>

      {kind && EITHER_BATTER.has(kind) && batters.length > 1 && (
        <Segmented
          label="Who is out?"
          value={playerOutId}
          onChange={setPlayerOutId}
          options={batters.map((id) => ({
            value: id,
            label: `${names[id] ?? id}${id === inn.strikerId ? ' (striker)' : ''}`,
          }))}
        />
      )}
      {kind && EITHER_BATTER.has(kind) && (
        <>
          <Segmented
            label="Runs completed"
            value={runs}
            onChange={setRuns}
            options={[0, 1, 2, 3].map((value) => ({ value, label: String(value) }))}
          />
          {runs > 0 && delivery !== 'wide' && (
            <Segmented
              label="Runs from"
              value={runsFrom}
              onChange={setRunsFrom}
              options={[
                { value: 'bat', label: 'Bat' },
                { value: 'bye', label: 'Byes' },
                { value: 'legBye', label: 'Leg byes' },
              ]}
            />
          )}
          <Segmented
            label="Had they crossed?"
            value={crossed ? 'yes' : 'no'}
            onChange={(value) => setCrossed(value === 'yes')}
            options={[
              { value: 'no', label: 'No' },
              { value: 'yes', label: 'Yes' },
            ]}
          />
        </>
      )}
      {kind && NEEDS_FIELDER.has(kind) && (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">
            {kind === 'caught'
              ? 'Caught by'
              : kind === 'stumped'
                ? 'Stumped by'
                : 'Fielder (optional)'}
          </p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Fielder">
            {roster[fielding].players.map((player) => (
              <button
                key={player.id}
                type="button"
                role="radio"
                aria-checked={fielderId === player.id}
                onClick={() => setFielderId(fielderId === player.id ? null : player.id)}
                className={`rounded-button min-h-12 border px-1 text-sm font-semibold ${
                  fielderId === player.id
                    ? 'border-brand bg-brand text-brand-ink'
                    : 'border-line bg-surface'
                }`}
              >
                {player.name}
                {player.id === inn.bowlerId ? ' (bowler)' : ''}
                {player.id === roster[fielding].keeperId ? ' †' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {problem && (
        <p role="alert" className="text-wicket text-sm">
          {problem}
        </p>
      )}
      <button
        type="button"
        disabled={!event || problem !== null}
        onClick={() => {
          if (!event) return;
          onOut(event);
          onDone();
        }}
        className="bg-wicket text-surface rounded-button min-h-16 px-4 text-lg font-bold disabled:opacity-40"
      >
        {event?.wicket
          ? `OUT — ${names[event.wicket.playerOutId] ?? ''} ${dismissalText(event.wicket, inn.bowlerId ?? undefined, names)}`
          : 'Choose how they were out'}
      </button>
    </section>
  );
}

function RetireSheet({
  state,
  names,
  onDone,
  onRetire,
}: {
  state: MatchState;
  names: Names;
  onDone: () => void;
  onRetire: (playerId: string, kind: 'hurt' | 'out') => void;
}) {
  const inn = state.innings.at(-1)!;
  const canReturn = state.conditions.retirement.retiredHurtCanReturn;
  const batters = [inn.strikerId, inn.nonStrikerId].filter((id): id is string => id !== null);
  return (
    <section aria-label="Retire batter" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Retire batter</h2>
        <button type="button" onClick={onDone} className="text-brand font-semibold">
          Cancel
        </button>
      </div>
      <p className="text-ink-muted text-sm">
        Retired hurt is not out{canReturn ? ' and can bat again later' : ''}. Retired out counts as
        a wicket.
      </p>
      {batters.map((id) => (
        <div key={id} className="flex flex-col gap-2">
          <p className="font-semibold">{names[id] ?? id}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['hurt', 'out'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  onRetire(id, kind);
                  onDone();
                }}
                aria-label={`${names[id] ?? id} retired ${kind}`}
                className="bg-surface border-line rounded-button min-h-14 border font-semibold"
              >
                Retired {kind}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function ExtraSheet({
  kind,
  state,
  roster,
  onDone,
  onExtra,
  onPenalty,
}: {
  kind: ExtraKind;
  state: MatchState;
  roster: ScoringSession['roster'];
  onDone: () => void;
  onExtra: (choice: ExtraChoice) => void;
  onPenalty: (side: TeamSide, runs: number) => void;
}) {
  const [from, setFrom] = useState<'bat' | 'bye' | 'legBye'>('bat');
  const c = state.conditions.extras;
  const inn = state.innings.at(-1)!;
  const fielding: TeamSide = inn.battingSide === 'home' ? 'away' : 'home';
  const pick = (choice: ExtraChoice) => {
    onExtra(choice);
    onDone();
  };

  let note = '';
  if (kind === 'wide') {
    note = `A wide is worth ${c.wideRuns}${c.wideRebowled ? ' and is bowled again' : ''}. Add any runs the batters ran.`;
  } else if (kind === 'noBall') {
    note = `A no-ball is worth ${c.noBallRuns}${c.freeHitOnNoBall ? '; the next ball is a free hit' : ''}. Add the runs and where they came from.`;
  } else if (kind === 'bye' || kind === 'legBye') {
    note = 'Runs the batters ran without hitting the ball. Four is a boundary.';
  }
  const options = kind === 'penalty' ? [] : extraOptions(kind, from);

  return (
    <section aria-label={EXTRA_TITLES[kind]} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{EXTRA_TITLES[kind]}</h2>
        <button type="button" onClick={onDone} className="text-brand font-semibold">
          Cancel
        </button>
      </div>
      {kind === 'penalty' ? (
        <>
          <p className="text-ink-muted text-sm">Penalty runs the umpire awards (usually 5).</p>
          <div className="grid grid-cols-2 gap-2">
            {([inn.battingSide, fielding] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => {
                  onPenalty(side, 5);
                  onDone();
                }}
                className="bg-surface border-line rounded-button min-h-16 border font-semibold"
              >
                5 to {roster[side].name}
                <span className="text-ink-muted block text-xs">
                  {side === inn.battingSide ? 'batting' : 'fielding'}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="text-ink-muted text-sm">{note}</p>
          {kind === 'noBall' && (
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs came from">
              {(['bat', 'bye', 'legBye'] as const).map((source) => (
                <button
                  key={source}
                  type="button"
                  role="radio"
                  aria-checked={from === source}
                  onClick={() => setFrom(source)}
                  className={`rounded-button min-h-12 border text-sm font-semibold ${
                    from === source
                      ? 'border-brand bg-brand text-brand-ink'
                      : 'border-line bg-surface'
                  }`}
                >
                  {source === 'bat' ? 'Off the bat' : source === 'bye' ? 'Byes' : 'Leg byes'}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {options.map(({ label, choice }) => (
              <button
                key={label}
                type="button"
                onClick={() => pick(choice)}
                className="bg-surface border-line rounded-button min-h-16 border font-semibold"
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function RunPad({
  onRuns,
  onPenalty,
  onRetire,
  onSwap,
}: {
  onRuns: (runs: number, boundary: boolean) => void;
  onPenalty?: () => void;
  onRetire?: () => void;
  /** Missing when only one batter is in (last man standing). */
  onSwap?: () => void;
}) {
  const [more, setMore] = useState(false);
  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Runs">
      {[0, 1, 2, 3].map((runs) => (
        <PadButton
          key={runs}
          onClick={() => onRuns(runs, false)}
          label={`${runs} run${runs === 1 ? '' : 's'}`}
        >
          {runs === 0 ? '•' : runs}
        </PadButton>
      ))}
      <PadButton onClick={() => onRuns(4, true)} label="Four, 4 runs" tone="four">
        4
      </PadButton>
      <PadButton onClick={() => onRuns(6, true)} label="Six, 6 runs" tone="six">
        6
      </PadButton>
      <button
        type="button"
        onClick={() => setMore(!more)}
        aria-expanded={more}
        className="border-line rounded-button col-span-2 min-h-16 border font-semibold"
      >
        {more ? 'Less' : 'More runs'}
      </button>
      {more && (
        <>
          <PadButton onClick={() => onRuns(5, false)} label="5 runs">
            5
          </PadButton>
          <PadButton onClick={() => onRuns(7, false)} label="7 runs">
            7
          </PadButton>
          {/* Runs run plus four overthrows: not a boundary, so they aren't a four or a six. */}
          <button
            type="button"
            onClick={() => onRuns(6, false)}
            className="bg-surface border-line rounded-button min-h-16 border font-semibold"
          >
            6 (not a six)
          </button>
          <PadButton onClick={() => onRuns(8, false)} label="8 runs">
            8
          </PadButton>
          <button
            type="button"
            onClick={() => onRuns(4, false)}
            className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
          >
            4 runs (not a four)
          </button>
          {onPenalty && (
            <button
              type="button"
              onClick={onPenalty}
              className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
            >
              Penalty runs
            </button>
          )}
          {onRetire && (
            <button
              type="button"
              onClick={onRetire}
              className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
            >
              Retire batter
            </button>
          )}
          {onSwap && (
            <button
              type="button"
              onClick={onSwap}
              className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
            >
              Swap strike
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function PlayerPicker({
  title,
  choices,
  onPick,
  selected,
}: {
  title: string;
  choices: Choice[];
  onPick: (playerId: string) => void;
  selected?: string | null;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {choices.length === 0 && <p className="text-ink-muted">Nobody left to choose.</p>}
      {choices.map(({ player, reason, figures }) => (
        <button
          key={player.id}
          type="button"
          disabled={reason !== null}
          aria-pressed={selected === player.id}
          onClick={() => onPick(player.id)}
          className={`rounded-button flex min-h-12 flex-col items-start border px-4 py-2 text-left disabled:opacity-50 ${
            selected === player.id
              ? 'border-brand bg-brand text-brand-ink'
              : 'border-line bg-surface'
          }`}
        >
          <span className="font-semibold">{player.name}</span>
          {(figures || reason) && (
            <span className="text-sm">{[figures, reason].filter(Boolean).join(' — ')}</span>
          )}
        </button>
      ))}
    </section>
  );
}

function OpenersPicker({
  state,
  battingSide,
  session,
  onStart,
}: {
  state: MatchState;
  battingSide: TeamSide;
  session: ScoringSession;
  onStart: (event: MatchEvent) => void;
}) {
  const { roster } = session;
  const bowlingTeam = battingSide === 'home' ? 'away' : 'home';
  const [striker, setStriker] = useState<string | null>(null);
  const [nonStriker, setNonStriker] = useState<string | null>(null);
  const [bowler, setBowler] = useState<string | null>(null);
  const problem = openersProblem(state, battingSide, striker, nonStriker, bowler);
  const previous = state.innings.at(-1);
  const batters = roster[battingSide].players.map((player) => ({ player, reason: null }));
  const bowlers = roster[bowlingTeam].players.map((player) => ({ player, reason: null }));

  return (
    <div className="flex flex-col gap-4">
      {previous && (
        <p className="bg-surface border-line rounded-card border p-3">
          {roster[previous.battingSide].name} {previous.runs}/{previous.wickets}.{' '}
          <strong>{inningsAim(state, battingSide, roster)}</strong>
        </p>
      )}
      <p className="text-lg font-bold">{roster[battingSide].name} bat</p>
      <PlayerPicker title="Striker" choices={batters} selected={striker} onPick={setStriker} />
      <PlayerPicker
        title="Non-striker"
        choices={batters.filter((c) => c.player.id !== striker)}
        selected={nonStriker}
        onPick={setNonStriker}
      />
      <PlayerPicker title="Opening bowler" choices={bowlers} selected={bowler} onPick={setBowler} />
      <button
        type="button"
        disabled={problem !== null}
        onClick={() =>
          onStart({
            type: 'inningsStart',
            battingSide,
            strikerId: striker!,
            nonStrikerId: nonStriker,
            bowlerId: bowler!,
          })
        }
        className="bg-brand text-brand-ink rounded-button min-h-14 px-4 font-semibold disabled:opacity-50"
      >
        Start innings
      </button>
      {problem && striker && <p className="text-ink-muted text-sm">{problem}</p>}
    </div>
  );
}

/**
 * Sunlight mode (on by default): a light screen that stays readable in bright sun. Turned off,
 * the scorer gets the app's own theme, which suits a floodlit evening match.
 */
function SunlightToggle() {
  const on = useSunlight();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="Sunlight mode"
      title={on ? 'Sunlight mode on' : 'Sunlight mode off'}
      onClick={() => setSunlight(!on)}
      className={`rounded-button flex size-11 items-center justify-center ${on ? 'text-brand' : 'text-ink-muted'}`}
    >
      <svg
        aria-hidden="true"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        {on ? (
          <>
            <circle cx="12" cy="12" r="4" fill="currentColor" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        )}
      </svg>
    </button>
  );
}
