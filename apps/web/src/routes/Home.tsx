import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router';
import { useAuth } from '../features/auth/auth-context';
import { AUTH_STORAGE_KEY, displayName, homeWhileChecking } from '../features/auth/stored-session';
import { TourHome } from '../features/home/TourHome';
import { isHomeLayout, useHomeLayout } from '../lib/site-settings';

// Visitors download only the home page they see; the dashboard and the other home page load
// when needed.
const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })));
const OrganizerHome = lazy(() =>
  import('../features/home/OrganizerHome').then((m) => ({ default: m.OrganizerHome })),
);
const loading = <p className="text-ink-muted p-6">Loading…</p>;

/** Signed out: what Cricoraa is and the way in. Signed in: a dashboard (ADR 0020). */
export function Home() {
  const auth = useAuth();
  if (auth.status === 'signedIn') {
    return (
      <Suspense fallback={loading}>
        <Dashboard userId={auth.user.id} name={displayName(auth.user)} />
      </Suspense>
    );
  }
  if (
    auth.status === 'loading' &&
    homeWhileChecking(localStorage.getItem(AUTH_STORAGE_KEY)) === 'wait'
  ) {
    return loading;
  }
  return <VisitorHome />;
}

/** The home page the admin chose in Site (ADR 0026); `?home=` previews another one. */
function VisitorHome() {
  const [params] = useSearchParams();
  const chosen = useHomeLayout();
  const preview = params.get('home');
  const layout = isHomeLayout(preview) ? preview : chosen;
  if (layout !== 'organizer') return <TourHome />;
  return (
    <Suspense fallback={loading}>
      <OrganizerHome />
    </Suspense>
  );
}
