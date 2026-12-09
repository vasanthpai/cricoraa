import { resolveEvents } from '@cricoraa/engine';
import type { BallEvent, MatchEvent } from '@cricoraa/schema';
import { useMemo, useState, type ReactNode } from 'react';
import { describeBall } from './describe-ball';
import { ballNumber, planEdit, stateBefore, type EditAnswers } from './edit-ball';
import { BallPad, PlayerPicker } from './ScoringScreen';
import { ballEvent, extraBallEvent } from './session';
import type { ScoringSession } from './use-scoring';

/**
 * Change or remove an earlier ball: score it again from the match as it stood, answer what
 * the app can't work out, check the preview, save one correction.
 */
export function EditBall({
  session,
  index,
  onClose,
  onSave,
}: {
  session: ScoringSession;
  index: number;
  onClose: () => void;
  /** Saves the correction; returns the problem, if any. */
  onSave: (correction: MatchEvent, ball: string) => Promise<string | null>;
}) {
  const { state, events, roster, names } = session;
  const conditions = state.conditions;
  const before = useMemo(() => stateBefore(conditions, events, index), [conditions, events, index]);
  const original = useMemo(() => {
    const resolved = resolveEvents(events);
    const event = resolved.ok ? resolved.value[index] : undefined;
    return event?.type === 'ball' ? event : null;
  }, [events, index]);
  // undefined: not chosen yet; null: remove the ball.
  const [replacement, setReplacement] = useState<BallEvent | null | undefined>(undefined);
  const [answers, setAnswers] = useState<EditAnswers>({});
  const [problem, setProblem] = useState<string | null>(null);

  if (!before || !original) {
    return (
      <Frame title="Edit ball" onClose={onClose}>
        <p role="alert" className="text-wicket">
          This ball can’t be edited.
        </p>
      </Frame>
    );
  }
  const ball = ballNumber(before);
  const title = `Edit ball ${ball}`;
  const back = () => {
    setReplacement(undefined);
    setAnswers({});
    setProblem(null);
  };

  if (replacement === undefined) {
    return (
      <Frame title={title} onClose={onClose}>
        <p className="text-ink-muted text-sm">
          Scored as <strong className="text-ink">{describeBall(original)}</strong>. Score it the way
          it should have been.
        </p>
        <BallPad
          state={before}
          roster={roster}
          names={names}
          editing
          onRuns={(runs, boundary) => setReplacement(ballEvent(before, runs, boundary))}
          onExtra={(choice) => setReplacement(extraBallEvent(before, choice))}
          onPenalty={() => undefined}
          onEvent={(event) => {
            if (event.type === 'ball') setReplacement(event);
          }}
        />
        <button
          type="button"
          onClick={() => setReplacement(null)}
          className="border-wicket text-wicket rounded-button min-h-12 border-2 font-semibold"
        >
          Remove this ball
        </button>
      </Frame>
    );
  }

  const plan = planEdit({ conditions, events, roster, index, replacement, answers });
  const name = (id: string) => names[id] ?? id;
  const bowlerQuestion =
    plan.kind === 'question' && plan.question.kind === 'bowler' ? plan.question : null;

  return (
    <Frame title={title} onClose={onClose}>
      {plan.kind === 'question' && plan.question.kind === 'strike' && (
        <section
          aria-label={`Who faced ball ${plan.question.ball}?`}
          className="flex flex-col gap-2"
        >
          <h2 className="text-lg font-bold">Who faced ball {plan.question.ball}?</h2>
          <p className="text-ink-muted text-sm">
            After this change the batters are at the other ends.
          </p>
          <button
            type="button"
            onClick={() => setAnswers({ ...answers, strike: 'follow' })}
            className="bg-surface border-line rounded-button flex min-h-12 flex-col items-start border px-4 py-2 text-left"
          >
            <span className="font-semibold">{name(plan.question.followId)}</span>
            <span className="text-sm">The strike changes from here on</span>
          </button>
          <button
            type="button"
            onClick={() => setAnswers({ ...answers, strike: 'asScored' })}
            className="bg-surface border-line rounded-button flex min-h-12 flex-col items-start border px-4 py-2 text-left"
          >
            <span className="font-semibold">{name(plan.question.asScoredId)}</span>
            <span className="text-sm">As scored: the batters swapped ends</span>
          </button>
        </section>
      )}
      {plan.kind === 'question' && plan.question.kind === 'newBatter' && (
        <PlayerPicker
          title={`Who came in? (faced ball ${plan.question.ball})`}
          choices={plan.question.choices}
          onPick={(id) => setAnswers({ ...answers, newBatterId: id })}
        />
      )}
      {bowlerQuestion && (
        <PlayerPicker
          title={`Who bowled over ${bowlerQuestion.over}?`}
          choices={bowlerQuestion.choices}
          onPick={(id) =>
            setAnswers({ ...answers, bowlers: { ...answers.bowlers, [bowlerQuestion.key]: id } })
          }
        />
      )}
      {plan.kind === 'blocked' && (
        <p role="alert" className="text-wicket font-semibold">
          {plan.reason}
        </p>
      )}
      {plan.kind === 'ready' && (
        <section aria-label="Preview" className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">Check the change</h2>
          <ul className="bg-surface border-line rounded-card flex flex-col gap-1 border p-3 text-sm">
            {plan.preview.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {problem && (
            <p role="alert" className="text-wicket text-sm font-semibold">
              {problem}
            </p>
          )}
          <button
            type="button"
            onClick={() => void onSave(plan.correction, ball).then(setProblem)}
            className="bg-brand text-brand-ink rounded-button min-h-14 text-lg font-bold"
          >
            Save change
          </button>
        </section>
      )}
      <button
        type="button"
        onClick={back}
        className="border-line rounded-button min-h-12 border font-semibold"
      >
        Score this ball again
      </button>
    </Frame>
  );
}

function Frame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{title}</h1>
        <button type="button" onClick={onClose} className="text-brand font-semibold">
          Cancel
        </button>
      </div>
      {children}
    </section>
  );
}
