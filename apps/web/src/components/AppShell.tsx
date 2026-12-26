import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../features/auth/auth-context';
import { NAV } from './nav';
import { ModeSwitch } from './ModeSwitch';
import { Logo, TopMenu } from './TopMenu';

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
      {/* Phones and tablets: the logo and the light/dark switch; the sections are at the bottom. */}
      <header className="bg-surface border-line flex min-h-14 items-center justify-between border-b px-4 lg:hidden">
        <Logo />
        <ModeSwitch />
      </header>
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
                  `flex flex-col items-center gap-1 pt-2.5 pb-3 text-xs font-semibold ${
                    isActive ? 'text-brand [&_svg]:stroke-[2.6]' : 'text-ink-muted'
                  }`
                }
              >
                <NavIcon to={item.to} />
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Line icons for the bottom bar, drawn in the text colour. */
const ICONS: Record<string, string[]> = {
  '/': ['M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  '/matches': ['M4 6h10M4 12h10M4 18h10', 'M17 15a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'],
  '/tournaments': [
    'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a3 3 0 0 0 4 3M16 6h4v2a3 3 0 0 1-4 3M12 13v4M8 21h8M9 17h6v4H9z',
  ],
  '/teams': [
    'M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
    'M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
  ],
  '/account': ['M4 21a8 8 0 0 1 16 0', 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0'],
};

function NavIcon({ to }: { to: string }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      {(ICONS[to] ?? []).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
