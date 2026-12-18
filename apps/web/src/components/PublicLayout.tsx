import { Outlet } from 'react-router';
import { useAuth } from '../features/auth/auth-context';
import { PublicBar, TopMenu } from './TopMenu';

/**
 * Pages anyone can open from a link. On a computer they get a bar at the top: the full menu
 * when signed in, so opening one from inside the app doesn't lose the navigation. On phones
 * they have no bar (ADR 0020).
 */
export function PublicLayout() {
  const auth = useAuth();
  return (
    <>
      {auth.status === 'signedIn' ? <TopMenu /> : <PublicBar />}
      <Outlet />
    </>
  );
}
