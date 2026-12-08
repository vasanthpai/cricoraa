import { applyTheme } from '@cricoraa/themes';
import type { MatchState } from '@cricoraa/engine';
import type { MatchEvent, TeamSide } from '@cricoraa/schema';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  openersProblem,
  penaltyEvent,
  resultText,
  scoreboard,
  thisOver,
  type Choice,
  type ExtraChoice,
  type LoggedBall,
  type Names,
} from './session';
import { useScoringSession, type ScoringSession } from './use-scoring';

/** Bright sun washes out dark screens: the scorer always gets the light theme. */
function useLightTheme() {
  useEffect(() => {
    const root = document.documentElement;
    applyTheme(root, 'classic', 'light');
    return () => {
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(root, 'classic', dark ? 'dark' : 'light');
    };
  }, []);
}

export function ScoringScreen() {
  const { matchId = '' } = useParams();
  const { session, loading, failed } = useScoringSession(matchId);
  useLightTheme();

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
  const step = nextStep(state, session.battingFirst);
  const log = useMemo(() => ballLog(state.conditions, events), [state.conditions, events]);
  const undoLabel = lastEventLabel(events, names);

  const record = async (event: MatchEvent, message: string | null = null) => {
    const problem = await session.record(event);
    setError(problem);
    setFeedback(problem ? null : message);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col">
      <div className="flex items-center justify-between px-4 pt-3 text-sm">
        <Link to={`/matches/${match.id}`} className="text-brand font-semibold">
          ← Match
        </Link>
        <span className="text-ink-muted">
          {roster.home.name} v {roster.away.name}
        </span>
      </div>

      <Header state={state} names={names} roster={roster} log={log} />

      {(error || session.replayError) && (
        <p role="alert" className="text-wicket mx-4 mt-2 text-sm font-semibold">
          {error ?? session.replayError}
        </p>
      )}

      <div className="flex flex-1 flex-col justify-end gap-3 p-4">
        {step.kind === 'ball' && (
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
          />
        )}
        {step.kind === 'bowler' && (
          <PlayerPicker
            title="Who bowls the next over?"
            choices={bowlerChoices(state, roster[bowlingSide(state)].players)}
            onPick={(id) => void record(bowlerChangeEvent(state, id), `${names[id]} to bowl`)}
          />
        )}
        {step.kind === 'batter' && (
          <PlayerPicker
            title="Who comes in to bat?"
            choices={batterChoices(state, roster[state.innings.at(-1)!.battingSide].players)}
            onPick={(id) => void record({ type: 'batterIn', playerId: id }, `${names[id]} in`)}
          />
        )}
        {step.kind === 'openers' && (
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
            <Link to={`/matches/${match.id}`} className="text-brand font-semibold">
              Back to the match
            </Link>
          </div>
        )}

        <div className="flex min-h-12 items-center justify-between gap-3">
          <p className="text-ink-muted text-sm" aria-live="polite">
            {feedback}
          </p>
          <button
            type="button"
            disabled={!undoLabel}
            onClick={() => void record({ type: 'undo' }, `Undone: ${undoLabel}`)}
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

function Header({
  state,
  names,
  roster,
  log,
}: {
  state: MatchState;
  names: Names;
  roster: ScoringSession['roster'];
  log: LoggedBall[];
}) {
  const board = scoreboard(state);
  const inn = state.innings.at(-1);
  if (!board || !inn) {
    return <p className="text-ink-muted px-4 py-6">The first innings hasn’t started yet.</p>;
  }
  const over = thisOver(state, log);
  const batter = (id: string | null, striker: boolean) => {
    if (!id) return null;
    const b = inn.batters[id];
    return (
      <p
        className={`flex justify-between px-2 py-1 ${striker ? 'bg-surface-muted rounded-button font-semibold' : ''}`}
        aria-label={striker ? 'Striker' : 'Non-striker'}
      >
        <span>
          {striker ? '▶ ' : '   '}
          {names[id] ?? id}
        </span>
        <span>
          {b?.runs ?? 0} ({b?.balls ?? 0})
        </span>
      </p>
    );
  };
  const bowler = inn.bowlerId ? inn.bowlers[inn.bowlerId] : null;

  return (
    <section aria-label="Score" className="border-line flex flex-col gap-2 border-b px-4 pt-2 pb-3">
      <div className="flex items-baseline justify-between">
        <p className="font-score text-4xl font-bold">
          {roster[board.battingSide].name} {board.runs}/{board.wickets}
        </p>
        <p className="font-score text-xl">{board.overs} ov</p>
      </div>
      <p className="text-ink-muted text-sm">
        RR {board.runRate}
        {board.chase &&
          ` · Need ${board.chase.need}${board.chase.ballsLeft !== null ? ` off ${board.chase.ballsLeft}` : ''} · RRR ${board.chase.requiredRate}`}
        {board.freeHit && <strong className="text-extra"> · FREE HIT</strong>}
      </p>
      <div className="flex flex-col text-base">
        {batter(inn.strikerId, true)}
        {batter(inn.nonStrikerId, false)}
      </div>
      {bowler && inn.bowlerId && (
        <p className="text-ink-muted px-2 text-sm">
          ● {names[inn.bowlerId] ?? inn.bowlerId}{' '}
          {Math.floor(bowler.legalBalls / state.conditions.ballsPerOver)}.
          {bowler.legalBalls % state.conditions.ballsPerOver}-{bowler.runs}-{bowler.wickets}
        </p>
      )}
      <ol aria-label="This over" className="flex flex-wrap gap-2 px-2">
        {over.map((ball, i) => (
          <li
            key={i}
            className={`rounded-button flex size-9 items-center justify-center border-2 text-sm font-bold ${dotStyle(ball.label)}`}
          >
            {ball.label}
          </li>
        ))}
      </ol>
    </section>
  );
}

function dotStyle(label: string): string {
  if (label.includes('W')) return 'border-wicket text-wicket';
  if (/wd|nb|b|lb/.test(label)) return 'border-extra text-extra';
  if (label === '4' || label === '6') return 'border-boundary text-boundary';
  return 'border-line text-ink';
}

function PadButton({
  children,
  onClick,
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="bg-surface border-line rounded-button font-score min-h-16 border text-2xl font-bold active:opacity-70"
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
function BallPad({
  state,
  roster,
  onRuns,
  onExtra,
  onPenalty,
}: {
  state: MatchState;
  roster: ScoringSession['roster'];
  onRuns: (runs: number, boundary: boolean) => void;
  onExtra: (choice: ExtraChoice) => void;
  onPenalty: (side: TeamSide, runs: number) => void;
}) {
  const [extra, setExtra] = useState<ExtraKind | null>(null);
  const inn = state.innings.at(-1)!;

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
      <RunPad onRuns={onRuns} onPenalty={() => setExtra('penalty')} />
      <div className="grid grid-cols-4 gap-2" aria-label="Extras">
        {(['wide', 'noBall', 'bye', 'legBye'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setExtra(kind)}
            className="border-extra text-extra rounded-button min-h-14 border-2 text-sm font-bold"
          >
            {EXTRA_BUTTONS[kind]}
          </button>
        ))}
      </div>
    </div>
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
  let options: { runs: number; label: string }[] = [];
  if (kind === 'wide') {
    note = `A wide is worth ${c.wideRuns}${c.wideRebowled ? ' and is bowled again' : ''}. Add any runs the batters ran.`;
    options = [0, 1, 2, 3, 4].map((runs) => ({
      runs,
      label: runs === 0 ? 'Wide only' : runs === 4 ? '+4 (boundary)' : `+${runs} run`,
    }));
  } else if (kind === 'noBall') {
    note = `A no-ball is worth ${c.noBallRuns}${c.freeHitOnNoBall ? '; the next ball is a free hit' : ''}. Add the runs and where they came from.`;
    options = (from === 'bat' ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4]).map((runs) => ({
      runs,
      label:
        runs === 0 ? 'No-ball only' : runs === 4 || runs === 6 ? `+${runs} (boundary)` : `+${runs}`,
    }));
  } else if (kind === 'bye' || kind === 'legBye') {
    note = 'Runs the batters ran without hitting the ball. Four is a boundary.';
    options = [1, 2, 3, 4].map((runs) => ({
      runs,
      label: runs === 4 ? '4 (boundary)' : String(runs),
    }));
  }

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
            {options.map(({ runs, label }) => (
              <button
                key={runs}
                type="button"
                onClick={() =>
                  pick(
                    kind === 'noBall'
                      ? { kind, runs, from: runs === 0 ? 'bat' : from }
                      : { kind: kind as 'wide' | 'bye' | 'legBye', runs },
                  )
                }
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
}: {
  onRuns: (runs: number, boundary: boolean) => void;
  onPenalty: () => void;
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
      <PadButton onClick={() => onRuns(4, true)} label="Four">
        4
      </PadButton>
      <PadButton onClick={() => onRuns(6, true)} label="Six">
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
          <button
            type="button"
            onClick={() => onRuns(4, false)}
            className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
          >
            4 run (not a boundary)
          </button>
          <button
            type="button"
            onClick={onPenalty}
            className="bg-surface border-line rounded-button col-span-2 min-h-16 border font-semibold"
          >
            Penalty runs
          </button>
        </>
      )}
    </div>
  );
}

function PlayerPicker({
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
          <strong>
            {roster[battingSide].name} need {previous.runs + 1} to win.
          </strong>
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
