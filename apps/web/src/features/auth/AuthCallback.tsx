import { Link, useLocation } from 'react-router';
import { useAuth } from './auth-context';
import { GoNext } from './GoNext';
import { authErrorMessage } from './redirect';

/**
 * Where Google and the magic link return. supabase-js exchanges the code on load; this page
 * only shows errors or sends the user on to where they started.
 */
export function AuthCallback() {
  const auth = useAuth();
  const location = useLocation();
  const error =
    authErrorMessage(new URLSearchParams(location.search)) ??
    authErrorMessage(new URLSearchParams(location.hash.slice(1)));

  if (!error && auth.status === 'signedIn') {
    return <GoNext />;
  }
  if (!error && auth.status === 'loading') {
    return <p className="text-ink-muted p-6 text-center">Signing you in…</p>;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">Couldn’t sign you in</h1>
      <p role="alert" className="text-wicket">
        {error ??
          'This link could not be used. Links only work in the browser they were requested from — type the code from the email instead, or ask for a new link.'}
      </p>
      <Link
        to="/sign-in"
        className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
      >
        Back to sign-in
      </Link>
    </main>
  );
}
