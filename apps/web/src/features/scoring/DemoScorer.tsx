import type { MatchEventInput } from '@cricoraa/schema';
import { formatOvers, runRate, type InningsState, type MatchResult } from '@cricoraa/engine';
import { describeBall } from './describe-ball';
import { DEMO_CONDITIONS, useDemoMatch } from './use-demo-match';

const BPO = DEMO_CONDITIONS.ballsPerOver;

const side = (s: 'home' | 'away') => (s === 'home' ? 'Home XI' : 'Away XI');

function resultText(r: MatchResult): string {
  if (r.kind === 'tie') return 'Match tied';
  if (r.kind === 'noResult') return 'No result';
  const m = r.margin;
  if (m.type === 'runs') return `${side(r.winner)} won by ${m.runs} runs`;
  if (m.type === 'wickets') return `${side(r.winner)} won by ${m.wickets} wickets`;
  return `${side(r.winner)} won (opponent conceded)`;
}

function Scoreline({ inn }: { inn: InningsState }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-ink-muted text-sm">{side(inn.battingSide)}</span>
      <span className="font-score text-score text-4xl font-bold tabular-nums">
        {inn.runs}/{inn.wickets}
        <span className="text-ink-muted ml-2 text-lg font-medium">
          ({formatOvers(inn.legalBalls, BPO)})
        </span>
      </span>
    </div>
  );
}

const BUTTONS: { label: string; input: MatchEventInput; tone?: 'boundary' | 'extra' }[] = [
  { label: '0', input: { type: 'ball' } },
  { label: '1', input: { type: 'ball', batRuns: 1 } },
  { label: '2', input: { type: 'ball', batRuns: 2 } },
  { label: '3', input: { type: 'ball', batRuns: 3 } },
  { label: '4', input: { type: 'ball', batRuns: 4, boundary: true }, tone: 'boundary' },
  { label: '6', input: { type: 'ball', batRuns: 6, boundary: true }, tone: 'boundary' },
  { label: 'Wide', input: { type: 'ball', extra: 'wide' }, tone: 'extra' },
  { label: 'No-ball', input: { type: 'ball', extra: 'noBall' }, tone: 'extra' },
  { label: 'Bye', input: { type: 'ball', extra: 'bye', extraRuns: 1 }, tone: 'extra' },
];

const toneClass = {
  boundary: 'text-boundary',
  extra: 'text-extra',
  none: 'text-ink',
};

export function DemoScorer() {
  const m = useDemoMatch();
  const inn = m.state.innings.at(-1);
  const currentOver = inn ? Math.floor(inn.legalBalls / BPO) : 0;
  const overBalls = m.balls.filter(
    (b) => b.innings === m.state.innings.length - 1 && b.over === currentOver,
  );

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Demo scorer · T10</h1>
        <button
          className="border-line text-ink-muted rounded-button border px-3 py-1 text-sm"
          onClick={m.reset}
        >
          Reset
        </button>
      </header>

      {inn && (
        <div className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
          <Scoreline inn={inn} />
          <div className="text-ink-muted flex justify-between text-sm">
            <span>CRR {runRate(inn.runs, inn.legalBalls, BPO).toFixed(2)}</span>
            {inn.target !== null && (
              <span>
                Need {Math.max(inn.target - inn.runs, 0)} off{' '}
                {(DEMO_CONDITIONS.oversPerInnings ?? 0) * BPO - inn.legalBalls}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {[inn.strikerId, inn.nonStrikerId].map((id, i) => {
              const b = id ? inn.batters[id] : undefined;
              return (
                <div key={i} className="bg-surface-muted rounded-button px-3 py-2">
                  {b ? (
                    <>
                      <span className="font-medium">
                        {b.playerId}
                        {i === 0 ? '*' : ''}
                      </span>{' '}
                      <span className="tabular-nums">
                        {b.runs} ({b.balls})
                      </span>
                    </>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex gap-1" aria-label="This over">
            {overBalls.map((b, i) => {
              const label = describeBall(b.event);
              const tone =
                label === 'W'
                  ? 'text-wicket'
                  : label === '4' || label === '6'
                    ? 'text-boundary'
                    : b.event.extra
                      ? 'text-extra'
                      : 'text-ink';
              return (
                <span
                  key={i}
                  className={`border-line ${tone} flex h-8 min-w-8 items-center justify-center rounded-full border px-1 text-xs font-semibold`}
                >
                  {label}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {m.state.result ? (
        <div className="bg-brand text-brand-ink rounded-card p-4 text-center font-semibold">
          {resultText(m.state.result)}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {BUTTONS.map((btn) => (
            <button
              key={btn.label}
              className={`bg-surface border-line rounded-button border py-4 text-lg font-semibold ${toneClass[btn.tone ?? 'none']}`}
              onClick={() => m.score(btn.input)}
            >
              {btn.label}
            </button>
          ))}
          <button
            className="bg-surface border-line text-wicket rounded-button col-span-2 border py-4 text-lg font-semibold"
            onClick={() =>
              inn?.strikerId &&
              m.score({ type: 'ball', wicket: { kind: 'bowled', playerOutId: inn.strikerId } })
            }
          >
            Wicket (bowled)
          </button>
          <button
            className="bg-surface-muted border-line text-ink rounded-button border py-4 text-lg font-semibold"
            onClick={m.undo}
          >
            Undo
          </button>
        </div>
      )}

      {m.error && (
        <p role="alert" className="text-wicket text-sm">
          {m.error}
        </p>
      )}
    </section>
  );
}
