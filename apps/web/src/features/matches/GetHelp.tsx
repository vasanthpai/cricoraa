import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useOnline } from '../../lib/use-online';
import { FormError, OfflineNotice, PrimaryButton, TextAreaField } from '../teams/fields';
import { fixErrorMessage, useAskForHelp, useStopHelp, type MatchDetails } from './api';
import { helpOpenUntil } from './fix-match';

const whenText = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Asks Cricoraa support to look at the match: the only way in for an admin (ADR 0021). */
export function HelpForm({
  match,
  onDone,
}: {
  match: MatchDetails;
  onDone: (message: string) => void;
}) {
  const online = useOnline();
  const ask = useAskForHelp(match.id);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim().length < 3) return setError('Say what went wrong.');
    setError(null);
    ask.mutate(note, {
      onSuccess: () => onDone('Support can see your message now.'),
      onError: (cause) => setError(fixErrorMessage(cause)),
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Get help"
      className="bg-surface border-line rounded-card flex flex-col gap-4 border p-4 md:max-w-xl"
      noValidate
    >
      <OfflineNotice />
      <TextAreaField
        label="What went wrong?"
        value={note}
        maxLength={300}
        placeholder="In over 4, ball 2 was a six, not a four"
        onChange={(event) => setNote(event.target.value)}
      />
      <p className="text-ink-muted text-sm">
        For 24 hours, Cricoraa support can then open this match
        {match.tournament_id && ' and its tournament'} and correct it. You can end that at any time.
        Everyone who can see the match also sees what support corrected, and why.
      </p>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || ask.isPending}>
        {ask.isPending ? 'Sending…' : 'Ask for help'}
      </PrimaryButton>
    </form>
  );
}

/** Shown to the people of the match while support may open it. */
export function HelpOpen({ match }: { match: MatchDetails }) {
  const stop = useStopHelp(match.id);
  const until = helpOpenUntil(match);
  if (!until) return null;
  return (
    <section
      aria-label="Help from support"
      className="bg-surface border-line rounded-card flex flex-col items-start gap-2 border p-4 md:max-w-xl"
    >
      <p className="font-semibold">You asked Cricoraa support for help</p>
      <p className="text-sm">“{match.support_requests!.note}”</p>
      <p className="text-ink-muted text-sm">
        Support can correct this match until {whenText(until)}. If you can, wait for them before you
        score more balls.
      </p>
      {stop.isError && <FormError message={fixErrorMessage(stop.error)} />}
      <button
        type="button"
        disabled={stop.isPending}
        onClick={() => stop.mutate()}
        className="text-brand min-h-11 text-sm font-semibold disabled:opacity-60"
      >
        End the help now
      </button>
    </section>
  );
}

/** Shown to the admin on a match they were asked to help with. */
export function SupportNotice({ match }: { match: MatchDetails }) {
  return (
    <section
      aria-label="You are support"
      className="border-extra rounded-card flex flex-col gap-1 border-2 p-4 text-sm md:max-w-xl"
    >
      <p className="font-semibold">You’re here as Cricoraa support</p>
      <p>“{match.support_requests?.note}”</p>
      <p className="text-ink-muted">Everyone who can see the match sees what you change.</p>
      <Link to={`/admin/matches?match=${match.id}`} className="text-brand font-semibold">
        Give your reason, or finish
      </Link>
    </section>
  );
}
