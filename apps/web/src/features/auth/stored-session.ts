import type { User } from '@supabase/supabase-js';

/** Where supabase-js keeps the session; fixed so the offline fallback can read it. */
export const AUTH_STORAGE_KEY = 'cricoraa.auth';

/**
 * The user from the stored session, without checking its expiry. Used only when the session
 * can't be refreshed because the phone is offline: a scorer must never be signed out mid-match
 * just because the access token expired without signal. The server still checks a fresh token
 * when the events sync.
 */
export function storedUser(raw: string | null): User | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || !('user' in parsed)) return null;
    const user = (parsed as { user: unknown }).user;
    if (typeof user !== 'object' || user === null || !('id' in user)) return null;
    return typeof (user as { id: unknown }).id === 'string' ? (user as User) : null;
  } catch {
    return null;
  }
}

/**
 * What the home page shows while the sign-in is checked: a saved sign-in will almost always turn
 * into the dashboard, so wait for it instead of flashing the visitor page first.
 */
export function homeWhileChecking(raw: string | null): 'wait' | 'visitor' {
  return storedUser(raw) ? 'wait' : 'visitor';
}

export function displayName(user: User): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name = meta?.full_name ?? meta?.name;
  if (typeof name === 'string' && name.trim()) return name.trim();
  return user.email?.split('@')[0] ?? 'Scorer';
}
