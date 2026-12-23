import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FORM_PAGE } from '../../components/page';
import { countUnsynced } from '../../lib/outbox';
import { queryClient } from '../../lib/query-client';
import { supabase } from '../../lib/supabase';
import { useIsAdmin } from '../admin/api';
import { useAuth } from '../auth/auth-context';
import { displayName } from '../auth/stored-session';
import { ModePicker } from './ModePicker';
import { ThemePicker } from './ThemePicker';

export function Account() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = useIsAdmin(auth.status === 'signedIn' ? auth.user.id : null);

  if (auth.status !== 'signedIn' || !supabase) return null;
  const client = supabase;

  // Signing out keeps the outbox: unsynced balls stay on the phone and sync after signing back
  // in. Still warn, because another account can't send them.
  const signOut = async () => {
    setBusy(true);
    const unsynced = pending === null ? await countUnsynced() : 0;
    if (unsynced > 0) {
      setPending(unsynced);
      setBusy(false);
      return;
    }
    await client.auth.signOut({ scope: 'local' });
    // The next account on this phone must not see this one's teams.
    queryClient.clear();
    navigate('/', { replace: true });
  };

  return (
    <main className={FORM_PAGE}>
      <h1 className="text-2xl font-bold">Account</h1>
      <dl className="bg-surface border-line rounded-card grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border p-4">
        <dt className="text-ink-muted">Name</dt>
        <dd>{displayName(auth.user)}</dd>
        <dt className="text-ink-muted">Email</dt>
        <dd className="break-all">{auth.user.email}</dd>
      </dl>
      <ThemePicker />
      <ModePicker />
      {isAdmin && (
        <Link
          to="/admin"
          className="bg-surface border-line rounded-button border px-4 py-3 text-center font-semibold"
        >
          Admin panel
        </Link>
      )}
      {pending !== null && pending > 0 && (
        <p role="alert" className="text-wicket text-sm">
          {pending} scored {pending === 1 ? 'ball has' : 'balls have'} not synced yet. They stay on
          this device and sync when you sign back in with this account.
        </p>
      )}
      {pending !== null && pending > 0 && (
        <button
          type="button"
          onClick={() => setPending(null)}
          className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold"
        >
          Cancel
        </button>
      )}
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={busy}
        className="bg-surface border-line text-wicket rounded-button border px-4 py-3 font-semibold disabled:opacity-60"
      >
        {pending ? 'Sign out anyway' : 'Sign out'}
      </button>
      <Link to="/privacy" className="text-ink-muted text-center text-sm underline">
        Privacy: what Cricoraa collects
      </Link>
      <Link to="/account/delete" className="text-ink-muted text-center text-sm underline">
        Delete my account
      </Link>
    </main>
  );
}
