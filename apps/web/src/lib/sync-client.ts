import { parseMatchEvent, type MatchEvent } from '@cricoraa/schema';
import type { SubmitResponse } from '@cricoraa/sync';
import { useSyncExternalStore } from 'react';
import { env } from './env';
import { adoptNewerEvents, loadEvents, replaceWithServerEvents } from './outbox';
import { supabase } from './supabase';
import { reportError, track } from './telemetry';
import {
  createSync,
  NotAllowedError,
  type LockHolder,
  type SyncState,
  type SyncTransport,
} from './sync';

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
  async takeLock(matchId, deviceId, force = false) {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.rpc('take_scorer_lock', {
      p_match_id: matchId,
      p_device_id: deviceId,
      p_force: force,
    });
    if (error) {
      // Not the creator, or no such match: the lock will never be ours.
      if (error.code === '42501' || error.code === 'P0002')
        throw new NotAllowedError(error.message);
      throw error;
    }
    const lock = data as { granted?: boolean; lastSeenAt?: string; holder?: LockHolder } | null;
    return {
      granted: lock?.granted === true,
      lastSeenAt: lock?.lastSeenAt ?? null,
      holder: lock?.holder ?? 'you',
    };
  },
  async releaseLock(matchId, deviceId) {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.rpc('release_scorer_lock', {
      p_match_id: matchId,
      p_device_id: deviceId,
    });
    if (error) throw error;
    return data === true;
  },
};

export const sync = createSync({
  transport,
  onProblem(matchId, state) {
    track('sync_failed', { reason: state.kind });
    const detail = 'message' in state ? `: ${state.message}` : '';
    reportError(`Sync ${state.kind}${detail}`, { where: 'sync', matchId });
  },
});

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

async function serverEvents(matchId: string) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('match_events')
    .select('seq, client_id, payload')
    .eq('match_id', matchId)
    .order('seq');
  if (error || !data || data.length === 0) return null;
  return data.map((row) => ({
    seq: row.seq,
    clientId: row.client_id,
    event: parseMatchEvent(row.payload),
  }));
}

/** What the server has, for support reading a match this device doesn't keep a copy of. */
export async function readServerEvents(matchId: string): Promise<MatchEvent[]> {
  const rows = await serverEvents(matchId).catch(() => null);
  return rows?.map((row) => row.event) ?? [];
}

/**
 * Loads the server's events for a match into this phone's outbox, replacing what the phone has
 * for it. Returns the events, or null when the server has none or can't be reached.
 */
export async function restoreFromServer(matchId: string): Promise<MatchEvent[] | null> {
  const rows = await serverEvents(matchId);
  if (!rows) return null;
  await replaceWithServerEvents(matchId, rows, Date.now());
  sync.reset(matchId);
  return rows.map((row) => row.event);
}

/**
 * Picks up entries the server has and this phone doesn't: support fixed the match. Returns the
 * events now on the phone, or null when nothing changed (also offline, or with balls waiting).
 */
export async function catchUpWithServer(matchId: string): Promise<MatchEvent[] | null> {
  if (!navigator.onLine) return null;
  const held = await loadEvents(matchId);
  if (held.length === 0) return null;
  const rows = await serverEvents(matchId).catch(() => null);
  if (!rows || !(await adoptNewerEvents(matchId, rows, Date.now()))) return null;
  sync.reset(matchId);
  return rows.map((row) => row.event);
}
