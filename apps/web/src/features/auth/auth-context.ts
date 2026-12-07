import { createContext, useContext } from 'react';
import type { User } from '@supabase/supabase-js';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  /** `offline`: the session couldn't be refreshed for lack of signal; the stored user is used. */
  | { status: 'signedIn'; user: User; offline: boolean };

export const AuthContext = createContext<AuthState>({ status: 'loading' });

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
