/**
 * Where to go after signing in. The path is remembered in localStorage rather than passed in the
 * redirect URL, so Supabase's redirect allow-list only needs `<origin>/auth/callback`, and the
 * magic link still lands the user where they started.
 */
export const NEXT_PATH_KEY = 'cricoraa.auth.next';

/** Only same-site paths: never `//evil.example` or `https://…` (open redirect). */
export function safeNext(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return '/';
  if (path.startsWith('/sign-in') || path.startsWith('/auth/')) return '/';
  return path;
}

export function rememberNext(storage: Storage, path: string): void {
  storage.setItem(NEXT_PATH_KEY, safeNext(path));
}

export function peekNext(storage: Storage): string {
  return safeNext(storage.getItem(NEXT_PATH_KEY));
}

export function clearNext(storage: Storage): void {
  storage.removeItem(NEXT_PATH_KEY);
}

export const callbackUrl = (origin: string) => `${origin}/auth/callback`;

/**
 * A readable message for an auth error returned in the callback URL (query or hash), or `null`.
 * Supabase sends `error`, `error_code` and `error_description`.
 */
export function authErrorMessage(params: URLSearchParams): string | null {
  const error = params.get('error');
  const code = params.get('error_code');
  if (!error && !code) return null;
  if (code === 'otp_expired') {
    return 'This sign-in link has expired or was already used. Ask for a new one.';
  }
  if (error === 'access_denied') return 'Sign-in was cancelled. Try again when you are ready.';
  return params.get('error_description') ?? 'Sign-in failed. Please try again.';
}
