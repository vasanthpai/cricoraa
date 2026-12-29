import type { ScoringEvent, TeamSide } from '@cricoraa/schema';
import { useState } from 'react';
import type { Roster } from './session';

/**
 * Scores level and the scorer settles it (ADR 0030): a super over, a tie, or a coin toss for the
 * winner. Local matches settle ties in all three ways; the people at the ground decide.
 */
export function TieSheet({
  roster,
  again,
  onDecide,
}: {
  roster: Roster;
  /** A super over has just been tied too. */
  again: boolean;
  onDecide: (event: ScoringEvent, message: string) => void;
}) {
  const [tossing, setTossing] = useState(false);
  const button = 'rounded-button min-h-14 border-2 px-4 font-semibold';
  return (
    <section
      aria-label="Scores level"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
    >
      <h2 className="font-display text-xl font-bold uppercase">
        {again ? 'The super over is tied too' : 'Scores level'}
      </h2>
      <p className="text-ink-muted text-sm">How do you want to settle it?</p>
      {!tossing ? (
        <>
          <button
            type="button"
            onClick={() =>
              onDecide(
                { type: 'tieDecision', decision: 'superOver' },
                again ? 'Another super over' : 'Super over',
              )
            }
            className={`bg-brand text-brand-ink border-brand ${button}`}
          >
            {again ? 'Play another super over' : 'Play a super over'}
          </button>
          <button
            type="button"
            onClick={() => onDecide({ type: 'tieDecision', decision: 'tie' }, 'Match tied')}
            className={`border-line ${button}`}
          >
            Leave it a tie
          </button>
          <button
            type="button"
            onClick={() => setTossing(true)}
            className={`border-line ${button}`}
          >
            Decide by coin toss
          </button>
        </>
      ) : (
        <>
          <p className="font-semibold">Who won the coin toss?</p>
          {(['home', 'away'] as const satisfies readonly TeamSide[]).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() =>
                onDecide(
                  { type: 'tieDecision', decision: 'coinToss', winner: side },
                  `${roster[side].name} won on the coin toss`,
                )
              }
              className={`border-brand ${button}`}
            >
              {roster[side].name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTossing(false)}
            className="text-ink-muted min-h-11 text-sm font-semibold"
          >
            Back
          </button>
        </>
      )}
    </section>
  );
}
