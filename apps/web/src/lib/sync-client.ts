import type { SubmitResponse } from '@cricoraa/sync';
import { useSyncExternalStore } from 'react';
import { env } from './env';
import { supabase } from './supabase';
import { createSync, type SyncState, type SyncTransport } from './sync';

/** The app's sync, talking to the real `submit-events` and scorer lock. */
const transport: SyncTransport = {
  async submit(request) {
    if (!supabase || !env.supabaseUrl || !env.supabaseAnonKey) {
      throw new Error('Supabase is not configured');
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      // Offline with an expired session isn't signed out: try again when there's signal.
      if (!navigator.onLine) throw new Error('Offline');
      return { ok: false, code: 'notSignedIn', message: 'Sign in to sync.' };
    }
    const response = await fetch(`${env.supabaseUrl}/functions/v1/submit-events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });
    // A reply that isn't ours (a gateway error page) counts as no reply: retried later.
    const body = (await response.json()) as SubmitResponse;
    if (typeof body?.ok !== 'boolean') throw new Error(`Unexpected reply (${response.status})`);
    return body;
  },
  async takeLock(matchId, deviceId) {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.rpc('take_scorer_lock', {
      p_match_id: matchId,
      p_device_id: deviceId,
    });
    if (error) {
      // Not the creator, or no such match: the lock will never be ours.
      if (error.code === '42501' || error.code === 'P0002') return { granted: false };
      throw error;
    }
    return { granted: (data as { granted?: boolean } | null)?.granted === true };
  },
};

export const sync = createSync({ transport });

/** Sends whatever is waiting at start-up, when signal returns, and after signing in. */
export function startSync(): void {
  if (!supabase) return;
  window.addEventListener('online', () => void sync.syncAll());
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') void sync.syncAll();
  });
}

export function useSyncState(matchId: string): SyncState | undefined {
  return useSyncExternalStore(sync.subscribe, () => sync.state(matchId));
}
