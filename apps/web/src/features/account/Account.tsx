import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { COLUMNS, PAGE } from '../../components/page';
import { countUnsynced } from '../../lib/outbox';
import { queryClient } from '../../lib/query-client';
import { supabase } from '../../lib/supabase';
import { hasBothModes, themeFlags, useAppTheme } from '../../lib/theme';
import { useIsAdmin } from '../admin/api';
import { useMyPlayer } from '../players/api';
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
  const theme = useAppTheme();
  const player = useMyPlayer(auth.status === 'signedIn' ? auth.user.id : null);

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

  const name = displayName(auth.user);
  const row = 'flex items-center gap-3 px-4 py-3';
  return (
    <main className={PAGE}>
      {/* A broadcast-style band with the person's initials, like a player page. */}
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex items-center gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <span
          aria-hidden="true"
          className="bg-accent text-accent-ink cut font-display relative flex size-16 shrink-0 items-center justify-center text-2xl font-extrabold"
        >
          {initials(name)}
        </span>
        <div className="relative flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase">
            Account
          </h1>
          <p className="text-panel-muted truncate text-sm">{name}</p>
        </div>
      </header>
      <div className={`${COLUMNS} lg:grid-cols-2`}>
        <div className="flex flex-col gap-6">
          <section aria-label="You" className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">You</h2>
            <dl className="bg-surface border-line rounded-card grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border p-4">
              <dt className="text-ink-muted text-sm font-bold tracking-wide uppercase">Name</dt>
              <dd>{name}</dd>
              <dt className="text-ink-muted text-sm font-bold tracking-wide uppercase">Email</dt>
              <dd className="break-all">{auth.user.email}</dd>
            </dl>
            {player.data && (
              <Link
                to={`/p/${player.data.id}`}
                className={`bg-surface border-line rounded-card border ${row}`}
              >
                <span className="flex-1">
                  <span className="block font-semibold">Your player profile</span>
                  <span className="text-ink-muted block text-sm">
                    {player.data.name}: matches, runs and wickets
                  </span>
                </span>
                <span className="font-display text-brand font-bold uppercase">Open</span>
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className={`bg-surface border-line rounded-card border font-semibold ${row}`}
              >
                Admin panel
              </Link>
            )}
          </section>
        </div>
        <div className="flex flex-col gap-6">
          {/* Nothing to choose with a one-mode theme and the picker off. */}
          {(themeFlags.picker || hasBothModes(theme)) && (
            <section aria-label="Look" className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">Look</h2>
              <ThemePicker />
              <ModePicker />
            </section>
          )}
          <section aria-label="Your data" className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">Your data</h2>
            <div className="bg-surface border-line rounded-card divide-line divide-y border">
              <Link to="/privacy" className={row}>
                <span className="flex-1">
                  <span className="block font-semibold">Privacy</span>
                  <span className="text-ink-muted block text-sm">
                    What Cricoraa collects and why
                  </span>
                </span>
              </Link>
              <Link to="/account/delete" className={row}>
                <span className="flex-1">
                  <span className="text-wicket block font-semibold">Delete my account</span>
                  <span className="text-ink-muted block text-sm">
                    You see what goes and what stays before anything is deleted
                  </span>
                </span>
              </Link>
            </div>
            {pending !== null && pending > 0 && (
              <p role="alert" className="text-wicket text-sm">
                {pending} scored {pending === 1 ? 'ball has' : 'balls have'} not synced yet. They
                stay on this device and sync when you sign back in with this account.
              </p>
            )}
            {pending !== null && pending > 0 && (
              <button
                type="button"
                onClick={() => setPending(null)}
                className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-lg font-bold uppercase"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={busy}
              className="border-line text-wicket rounded-button font-display border-2 px-4 py-3 text-lg font-bold tracking-wide uppercase disabled:opacity-60"
            >
              {pending ? 'Sign out anyway' : 'Sign out'}
            </button>
          </section>
        </div>
      </div>
    </main>
  );
}

/** "RK" for Ravi Kumar. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0]![0]}${words.at(-1)![0]}`.toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}
