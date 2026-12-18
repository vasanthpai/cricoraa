import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../features/auth/auth-context';
import { NAV } from './nav';
import { TopMenu } from './TopMenu';

/**
 * Signed-in layout (ADR 0020). On a computer (1024px and up) a top menu; on phones and tablets
 * a bottom navigation bar sized for thumbs. Only one of the two is ever shown, so each is the
 * page's "Main" navigation.
 */
export function AppShell() {
  const auth = useAuth();
  const offline = auth.status === 'signedIn' && auth.offline;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopMenu />
      {offline && (
        <p className="bg-surface-muted text-ink-muted px-4 py-2 text-center text-sm">
          Offline — your scoring is saved on this device.
        </p>
      )}
      <div className="flex-1 pb-20 lg:pb-0">
        <Outlet />
      </div>
      <nav
        aria-label="Main"
        className="bg-surface border-line fixed inset-x-0 bottom-0 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto flex max-w-md md:max-w-2xl">
          {NAV.map((item) => (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `block py-4 text-center text-sm font-semibold ${isActive ? 'text-brand' : 'text-ink-muted'}`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
