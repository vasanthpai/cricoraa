import { useQueryClient } from '@tanstack/react-query';
import type { MatchEvent, TeamSide } from '@cricoraa/schema';
import { useState, type FormEvent } from 'react';
import { useOnline } from '../../lib/use-online';
import { Choice } from '../matches/setup-steps';
import { FormError, PrimaryButton } from '../teams/fields';
import type { Fixture } from './api';
import { recordMatchEvent } from './record-result';
import { resultEvent, type OffFieldKind } from './table';

const KINDS: { kind: OffFieldKind; label: string; detail: string }[] = [
  { kind: 'walkover', label: 'Walkover', detail: 'One team didn’t turn up.' },
  { kind: 'forfeit', label: 'Forfeit', detail: 'One team refused to play.' },
  { kind: 'awarded', label: 'Awarded', detail: 'You decided the match, for example on a protest.' },
  { kind: 'abandoned', label: 'Abandoned', detail: 'Rain or an unfit ground. No winner.' },
];

function pointsText(kind: OffFieldKind, knockout: boolean): string {
  if (knockout) {
    return kind === 'abandoned'
      ? 'Who goes through follows the stage’s rule for a match with no result.'
      : 'They win the knockout match.';
  }
  return kind === 'abandoned'
    ? 'Both teams get the points for no result. It doesn’t change net run rate.'
    : 'Points follow the tournament’s rules. It doesn’t change net run rate.';
}

/** Saves an event and refreshes the tournament; tells the form what to show. */
function useRecord(matchId: string) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [held, setHeld] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const record = async (event: MatchEvent): Promise<boolean> => {
    setSaving(true);
    setMessage(null);
    try {
      const outcome = await recordMatchEvent(matchId, event, held);
      setHeld(outcome.kind === 'held');
      if (outcome.kind === 'held') {
        setMessage(
          'Another phone is set to score this match. Tap again to record it here instead.',
        );
        return false;
      }
      if (outcome.kind === 'failed') {
        setMessage(outcome.message);
        return false;
      }
      if (outcome.kind === 'waiting') {
        setMessage('Saved on this phone. The table updates when it reaches the server.');
        return false;
      }
      await queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      return true;
    } catch {
      setMessage('Couldn’t save the result. Check your connection and try again.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { record, saving, message, setMessage };
}

/** Records how a match ended without being played. */
export function RecordResult({
  fixture: f,
  names,
  knockout = false,
  onClose,
}: {
  fixture: Fixture;
  names: Record<TeamSide, string>;
  knockout?: boolean;
  onClose: () => void;
}) {
  const online = useOnline();
  const { record, saving, message, setMessage } = useRecord(f.id);
  const [kind, setKind] = useState<OffFieldKind | null>(null);
  const [winner, setWinner] = useState<TeamSide | undefined>();

  const save = async (submit: FormEvent) => {
    submit.preventDefault();
    if (!kind) return setMessage('Choose what happened.');
    const event = resultEvent({ kind, winner });
    if (!event) return setMessage('Choose who gets the win.');
    if (await record(event)) onClose();
  };

  return (
    <form
      onSubmit={(submit) => void save(submit)}
      aria-label={`Result of match ${f.match_number}`}
      className="flex flex-col gap-4"
      noValidate
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">What happened?</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <Choice
              key={k.kind}
              name={`kind-${f.id}`}
              checked={kind === k.kind}
              onChange={() => {
                setKind(k.kind);
                setMessage(null);
              }}
            >
              {k.label}
            </Choice>
          ))}
        </div>
        {kind && (
          <p className="text-ink-muted text-sm">{KINDS.find((k) => k.kind === kind)!.detail}</p>
        )}
      </fieldset>
      {kind && kind !== 'abandoned' && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Who gets the win?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['home', 'away'] as const).map((side) => (
              <Choice
                key={side}
                name={`winner-${f.id}`}
                checked={winner === side}
                onChange={() => {
                  setWinner(side);
                  setMessage(null);
                }}
              >
                {names[side]}
              </Choice>
            ))}
          </div>
        </fieldset>
      )}
      {kind && <p className="text-ink-muted text-sm">{pointsText(kind, knockout)}</p>}
      <FormError message={message} />
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onClose}
          className="border-line rounded-button border px-4 py-2 font-semibold"
        >
          Cancel
        </button>
        <PrimaryButton type="submit" disabled={!online || saving}>
          {saving ? 'Saving…' : 'Save result'}
        </PrimaryButton>
      </div>
    </form>
  );
}

/** Takes back a result recorded without play. The event log keeps both. */
export function UndoResult({ fixture: f }: { fixture: Fixture }) {
  const online = useOnline();
  const { record, saving, message } = useRecord(f.id);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!online || saving}
        onClick={() => {
          if (!confirm) return setConfirm(true);
          void record({ type: 'undo' });
        }}
        className="text-wicket font-semibold disabled:opacity-60"
      >
        {confirm ? 'Tap again to undo' : 'Undo result'}
      </button>
      <FormError message={message} />
    </>
  );
}
