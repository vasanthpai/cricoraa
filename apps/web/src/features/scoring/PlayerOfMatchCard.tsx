import type { MatchState } from '@cricoraa/engine';
import type { ImpactWeights, MatchEvent, ScoringEvent } from '@cricoraa/schema';
import { useMemo, useState } from 'react';
import { useTournament } from '../tournaments/api';
import { playerOfMatchChoices, STANDARD_IMPACT, type Choice } from './player-of-match';
import type { Roster } from './session';

interface Props {
  state: MatchState;
  events: readonly MatchEvent[];
  roster: Roster;
  tournamentId: string | null;
  onPick: (event: ScoringEvent, message: string) => void;
}

/**
 * After the result (ADR 0032): the app suggests the player of the match from the impact score,
 * and the scorer accepts it or picks someone else. Saved as a match event, so it works offline.
 */
export function PlayerOfMatchCard(props: Props) {
  return props.tournamentId ? (
    <WithTournament {...props} tournamentId={props.tournamentId} />
  ) : (
    <Card {...props} weights={STANDARD_IMPACT} />
  );
}

/** A fixture uses its tournament's weights; the standard ones until they load (or offline). */
function WithTournament(props: Props & { tournamentId: string }) {
  const tournament = useTournament(props.tournamentId);
  return <Card {...props} weights={tournament.data?.rules.awards.impact ?? STANDARD_IMPACT} />;
}

function Card({ state, events, roster, onPick, weights }: Props & { weights: ImpactWeights }) {
  const choices = useMemo(
    () => playerOfMatchChoices(state, events, roster, weights),
    [state, events, roster, weights],
  );
  const [picking, setPicking] = useState(false);
  const chosen = choices.find((c) => c.playerId === state.playerOfMatch);
  const suggestion = choices[0];
  if (!suggestion) return null;

  const pick = (c: Choice) => {
    setPicking(false);
    onPick({ type: 'playerOfMatch', playerId: c.playerId }, `Player of the match: ${c.name}`);
  };
  const button = 'rounded-button min-h-12 border-2 px-4 font-semibold';

  return (
    <section
      aria-label="Player of the match"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4 text-left"
    >
      <h2 className="font-display text-lg font-bold uppercase">Player of the match</h2>
      {picking ? (
        <>
          <p className="text-ink-muted text-sm">
            Best first, by impact score (runs, wickets, catches and run rate, plus a bonus for the
            winning side).
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {choices.map((c) => (
              <li key={c.playerId}>
                <button
                  type="button"
                  onClick={() => pick(c)}
                  aria-pressed={c.playerId === state.playerOfMatch}
                  className="border-line aria-pressed:border-brand rounded-button flex min-h-12 w-full items-center justify-between gap-3 border-2 px-3 py-2 text-left"
                >
                  <span>
                    <span className="font-semibold">{c.name}</span>{' '}
                    <span className="text-ink-muted text-sm">{roster[c.side].name}</span>
                    {c.figures && <span className="block text-sm">{c.figures}</span>}
                  </span>
                  {c.score !== null && (
                    <span className="text-ink-muted shrink-0 text-sm">impact {c.score}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setPicking(false)}
            className="text-ink-muted min-h-11 text-sm font-semibold"
          >
            Back
          </button>
        </>
      ) : chosen ? (
        <>
          <Named choice={chosen} roster={roster} />
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="text-brand min-h-11 self-start text-sm font-semibold"
          >
            Change
          </button>
        </>
      ) : (
        <>
          <p className="text-ink-muted text-sm">Suggested</p>
          <Named choice={suggestion} roster={roster} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => pick(suggestion)}
              className={`bg-brand text-brand-ink border-brand ${button}`}
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={`border-line ${button}`}
            >
              Pick another
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Named({ choice, roster }: { choice: Choice; roster: Roster }) {
  return (
    <p className="m-0">
      <span className="text-score text-xl font-bold">{choice.name}</span>{' '}
      <span className="text-ink-muted">{roster[choice.side].name}</span>
      {choice.figures && <span className="block">{choice.figures}</span>}
      {choice.score !== null && (
        <span className="text-ink-muted block text-sm">Impact {choice.score}</span>
      )}
    </p>
  );
}
