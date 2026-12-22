import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { FORM_PAGE } from '../../components/page';
import { countUnsynced, forgetEverything } from '../../lib/outbox';
import { queryClient } from '../../lib/query-client';
import { supabase } from '../../lib/supabase';
import { sync } from '../../lib/sync-client';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { clearNext } from '../auth/redirect';
import { FormError, TextField } from '../teams/fields';
import {
  isConfirmed,
  useDeleteAccount,
  useDeletionPreview,
  type DeletionPreview,
} from './deletion';

/** Shows what goes and what stays, by name, before the person types DELETE (ADR 0023). */
export function DeleteAccount() {
  const auth = useAuth();
  const userId = auth.status === 'signedIn' ? auth.user.id : '';
  const preview = useDeletionPreview(userId);
  const online = useOnline();

  return (
    <main className={FORM_PAGE}>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Delete my account</h1>
        <p>It happens at once and can’t be undone, not even by us.</p>
      </div>
      {!online && (
        <p className="bg-surface-muted text-ink-muted rounded-card px-4 py-3 text-sm">
          You’re offline. Connect to delete your account.
        </p>
      )}
      {preview.data ? (
        preview.data.isAdmin ? (
          <p>
            This account is a platform admin. Remove it from the admins first, then come back here.
          </p>
        ) : (
          <>
            <WhatHappens preview={preview.data} />
            <DeleteForm playerNames={preview.data.playerNames} />
          </>
        )
      ) : preview.isError ? (
        <p role="alert" className="text-wicket">
          Couldn’t load what would be deleted. Check your connection and try again.
        </p>
      ) : (
        <p className="text-ink-muted">Checking what would be deleted…</p>
      )}
      <Link to="/account" className="text-brand font-semibold">
        Keep my account
      </Link>
    </main>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="bg-surface border-line rounded-card flex flex-col gap-2 border p-4"
    >
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function WhatHappens({ preview: { deleted, left } }: { preview: DeletionPreview }) {
  const staying = [
    ...left.tournaments.map((t) => ({ ...t, to: `/tournaments/${t.id}`, what: 'tournament' })),
    ...left.teams.map((t) => ({ ...t, to: `/teams/${t.id}`, what: 'team' })),
  ];
  return (
    <>
      {staying.length > 0 && (
        <Card title="Hand these over first?">
          <p className="text-ink-muted text-sm">
            These stay for everyone who played in them, but you won’t be there to run them. Open one
            to hand it to someone else.
          </p>
          <ul className="flex flex-col">
            {staying.map(({ id, name, to, what }) => (
              <li key={id}>
                <Link to={to} className="flex min-h-11 items-center justify-between gap-3">
                  <span className="text-brand font-semibold">{name}</span>
                  <span className="text-ink-muted text-sm">{what}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="What is deleted">
        <ul className="list-disc pl-5">
          <li>Your name, email, picture and sign-in, on every phone</li>
          <li>Contact names and numbers of your teams</li>
          {deleted.tournaments.length > 0 && <li>Tournaments: {deleted.tournaments.join(', ')}</li>}
          {deleted.teams.length > 0 && <li>Teams: {deleted.teams.join(', ')}</li>}
          {deleted.matches > 0 && (
            <li>
              {deleted.matches === 1 ? '1 private match' : `${deleted.matches} private matches`},
              with every ball
            </li>
          )}
        </ul>
      </Card>
      <Card title="What stays">
        <p>
          Public matches, their scorecards and tables. They belong to everyone who played in them.
        </p>
        {left.matchesToScore > 0 && (
          <p>
            You’re the scorer of{' '}
            {left.matchesToScore === 1 ? '1 match' : `${left.matchesToScore} matches`} that
            {left.matchesToScore === 1 ? ' isn’t' : ' aren’t'} over. The organizer will need another
            scorer.
          </p>
        )}
      </Card>
    </>
  );
}

function DeleteForm({ playerNames }: { playerNames: string[] }) {
  const online = useOnline();
  const navigate = useNavigate();
  const remove = useDeleteAccount();
  const [keepName, setKeepName] = useState(false);
  const [loseBalls, setLoseBalls] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Balls waiting on this phone would be lost for both teams. They are sent while this is open.
  const unsent = useQuery({
    queryKey: ['account', 'unsent'],
    queryFn: countUnsynced,
    networkMode: 'always',
    refetchInterval: 2000,
  });
  const waiting = unsent.data ?? 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isConfirmed(typed)) return setError('Type DELETE to confirm.');
    // Counted again: a ball may have been scored in another tab.
    if (!loseBalls && (await countUnsynced()) > 0) {
      await unsent.refetch();
      return setError('Some balls on this phone haven’t been sent yet.');
    }
    try {
      await remove.mutateAsync(keepName);
    } catch (cause) {
      return setError((cause as Error).message);
    }
    // Leave the signed-in pages first, or signing out would send them to the sign-in page.
    await navigate('/account-deleted', { replace: true });
    await forgetEverything();
    await supabase?.auth.signOut({ scope: 'local' });
    clearNext(localStorage);
    queryClient.clear();
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      aria-label="Delete my account"
      className="flex flex-col gap-5"
      noValidate
    >
      {playerNames.length > 0 && (
        <fieldset className="bg-surface border-line rounded-card flex flex-col gap-1 border p-4">
          <legend className="px-1 font-semibold">Your name in old scorecards</legend>
          <p className="text-ink-muted text-sm">Your runs and wickets stay either way.</p>
          {[
            { keep: false, label: 'Show “Former player” instead' },
            { keep: true, label: `Keep “${playerNames.join('”, “')}”` },
          ].map(({ keep, label }) => (
            <label key={label} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="radio"
                name="name"
                checked={keepName === keep}
                onChange={() => setKeepName(keep)}
                className="accent-brand size-5 shrink-0"
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      {waiting > 0 && (
        <Card title="Balls not sent yet">
          <p>
            {waiting === 1 ? '1 ball' : `${waiting} balls`} scored on this phone{' '}
            {waiting === 1 ? 'hasn’t' : 'haven’t'} reached the server. Send{' '}
            {waiting === 1 ? 'it' : 'them'} first, or both teams lose{' '}
            {waiting === 1 ? 'it' : 'them'}.
          </p>
          <button
            type="button"
            disabled={!online}
            onClick={() => void sync.syncAll()}
            className="bg-brand text-brand-ink rounded-button self-start px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            Send now
          </button>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={loseBalls}
              onChange={(event) => setLoseBalls(event.target.checked)}
              className="accent-brand size-5 shrink-0"
            />
            They can’t be sent. Delete them too.
          </label>
        </Card>
      )}
      <TextField
        label="Type DELETE to confirm"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
      <FormError message={error} />
      <button
        type="submit"
        disabled={!online || remove.isPending || (waiting > 0 && !loseBalls)}
        className="bg-surface border-wicket text-wicket rounded-button border px-4 py-3 font-semibold disabled:opacity-60"
      >
        {remove.isPending ? 'Deleting…' : 'Delete my account for good'}
      </button>
    </form>
  );
}

/** Public: by now there is no account to show it to. */
export function AccountDeleted() {
  return (
    <main className={FORM_PAGE}>
      <h1 className="text-2xl font-bold">Your account is deleted</h1>
      <p>
        Your details are gone from Cricoraa and from this phone. Google may still list Cricoraa
        among your connected apps; you can remove it in your Google account.
      </p>
      <p>Thank you for the cricket.</p>
      <Link to="/" className="text-brand font-semibold">
        Go to the home page
      </Link>
    </main>
  );
}
