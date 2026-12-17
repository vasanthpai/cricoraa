import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../features/auth/auth-context';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/tournaments', label: 'Tournaments', end: false },
  { to: '/teams', label: 'Teams', end: false },
  { to: '/account', label: 'Account', end: false },
];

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
          Offline — your scoring is saved on this phone.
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

/** The computer's menu: the sections on the left, a new match and the account on the right. */
function TopMenu() {
  const sections = NAV.slice(0, 3);
  const account = NAV[3]!;
  return (
    <header className="bg-surface border-line sticky top-0 z-10 hidden border-b lg:block">
      <div className="mx-auto flex max-w-[85rem] items-center gap-8 px-10 py-3">
        <Link to="/" className="text-ink flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="bg-brand text-brand-ink rounded-button font-score flex size-9 items-center justify-center text-xl font-bold"
          >
            C
          </span>
          <span className="font-display text-xl font-bold">Cricoraa</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 items-center gap-1.5">
          {sections.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `rounded-tab border-b-2 px-4 py-2 font-semibold ${
                  isActive
                    ? 'bg-tab-on text-tab-on-ink border-tab-on-line'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/matches/new"
            className="bg-brand text-brand-ink rounded-button ml-auto px-4 py-2 font-semibold"
          >
            + New match
          </Link>
          <NavLink
            to={account.to}
            aria-label={account.label}
            title={account.label}
            className={({ isActive }) =>
              `bg-surface-muted border-line flex size-10 items-center justify-center rounded-full border ${
                isActive ? 'text-brand border-brand' : 'text-ink'
              }`
            }
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
