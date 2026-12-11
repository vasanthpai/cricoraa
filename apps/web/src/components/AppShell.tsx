import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../features/auth/auth-context';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/tournaments', label: 'Tournaments', end: false },
  { to: '/teams', label: 'Teams', end: false },
  { to: '/account', label: 'Account', end: false },
];

/** Signed-in layout: page content above a bottom navigation bar sized for thumbs. */
export function AppShell() {
  const auth = useAuth();
  const offline = auth.status === 'signedIn' && auth.offline;

  return (
    <div className="flex min-h-dvh flex-col">
      {offline && (
        <p className="bg-surface-muted text-ink-muted px-4 py-2 text-center text-sm">
          Offline — your scoring is saved on this phone.
        </p>
      )}
      <div className="flex-1 pb-20">
        <Outlet />
      </div>
      <nav
        aria-label="Main"
        className="bg-surface border-line fixed inset-x-0 bottom-0 border-t pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="mx-auto flex max-w-md">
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
