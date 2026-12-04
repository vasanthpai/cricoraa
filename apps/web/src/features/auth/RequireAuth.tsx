import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './auth-context';
import { rememberNext } from './redirect';

/** Signed-in pages. Public pages (live match, demo) sit outside this route. */
export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return <p className="text-ink-muted p-6 text-center">Loading…</p>;
  }
  if (auth.status === 'signedOut') {
    rememberNext(localStorage, location.pathname + location.search);
    return <Navigate to="/sign-in" replace />;
  }
  return <Outlet />;
}
