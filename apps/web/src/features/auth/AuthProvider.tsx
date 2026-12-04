import { useEffect, useState, type ReactNode } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { AuthContext, type AuthState } from './auth-context';
import { AUTH_STORAGE_KEY, storedUser } from './stored-session';

/**
 * Tracks the signed-in user. `getSession()` waits for supabase-js to finish reading the URL
 * (magic link or Google code exchange), so the callback page sees the final state.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(
    supabase ? { status: 'loading' } : { status: 'signedOut' },
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (data.session) {
        setState({ status: 'signedIn', user: data.session.user, offline: false });
        return;
      }
      // No signal and an expired token: keep the scorer signed in with the stored user.
      // supabase-js keeps the session and refreshes it once the phone is back online.
      const user =
        error && isAuthRetryableFetchError(error)
          ? storedUser(localStorage.getItem(AUTH_STORAGE_KEY))
          : null;
      setState(user ? { status: 'signedIn', user, offline: true } : { status: 'signedOut' });
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session) setState({ status: 'signedIn', user: session.user, offline: false });
      else if (event === 'SIGNED_OUT') setState({ status: 'signedOut' });
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
