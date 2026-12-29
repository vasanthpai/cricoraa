import type { MatchState } from '@cricoraa/engine';
import type { MatchEvent } from '@cricoraa/schema';
import { useState, type FormEvent } from 'react';
import { TextField } from '../teams/fields';
import { canRevise, endings, revision, revisionForm, type Ending } from './interruptions';
import type { Roster } from './session';

/** Rain and early finishes. Nothing is saved until the scorer has seen what it leads to. */
export function InterruptionSheet({
  state,
  roster,
  onEvent,
  onDone,
}: {
  state: MatchState;
  roster: Roster;
  onEvent: (event: MatchEvent, message: string) => void;
  onDone: () => void;
}) {
  const [ending, setEnding] = useState<Ending | null>(null);
  const save = (event: MatchEvent, message: string) => {
    onEvent(event, message);
    onDone();
  };

  return (
    <section aria-label="Rain or end the match" className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Rain or end the match</h2>
        <button
          type="button"
          onClick={ending ? () => setEnding(null) : onDone}
          className="text-brand min-h-11 font-semibold"
        >
          {ending ? 'Back' : 'Cancel'}
        </button>
      </div>
      {ending ? (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">{ending.label}</p>
          <p>{ending.effect}</p>
          <p className="text-ink-muted text-sm">You can undo it.</p>
          <button
            type="button"
            onClick={() => save(ending.event, ending.label)}
            className="bg-wicket text-surface rounded-button min-h-14 px-4 text-lg font-bold"
          >
            Confirm
          </button>
        </div>
      ) : (
        <>
          {canRevise(state) && <ReviseForm state={state} roster={roster} onSave={save} />}
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Stop early</h3>
            {endings(state, roster).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setEnding(option)}
                className="bg-surface border-line rounded-button min-h-14 border px-4 text-left font-semibold"
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function ReviseForm({
  state,
  roster,
  onSave,
}: {
  state: MatchState;
  roster: Roster;
  onSave: (event: MatchEvent, message: string) => void;
}) {
  const [saved] = useState(() => revisionForm(state));
  const [form, setForm] = useState(saved);
  const result = revision(state, form, roster);
  const changed = form.overs !== saved.overs || form.target !== saved.target;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (result.ok) onSave(result.event, result.effect);
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Change overs"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
      noValidate
    >
      <h3 className="font-semibold">Change overs{saved.target && ' or target'}</h3>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Overs per innings"
          inputMode="numeric"
          maxLength={2}
          value={form.overs}
          onChange={(event) => setForm({ ...form, overs: event.target.value })}
          autoComplete="off"
        />
        {saved.target && (
          <TextField
            label="Target"
            inputMode="numeric"
            maxLength={4}
            value={form.target}
            onChange={(event) => setForm({ ...form, target: event.target.value })}
            autoComplete="off"
          />
        )}
      </div>
      {saved.target && (
        <p className="text-ink-muted text-sm">
          The umpires decide the new target. It doesn’t change with the overs by itself.
        </p>
      )}
      <p
        aria-live="polite"
        className={changed && !result.ok ? 'text-wicket text-sm' : 'text-sm font-semibold'}
      >
        {changed && (result.ok ? result.effect : result.error)}
      </p>
      <button
        type="submit"
        disabled={!result.ok}
        className="bg-brand text-brand-ink rounded-button min-h-14 px-4 font-semibold disabled:opacity-50"
      >
        Save change
      </button>
    </form>
  );
}
