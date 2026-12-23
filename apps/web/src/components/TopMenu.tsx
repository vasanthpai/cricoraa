import { Link, NavLink } from 'react-router';
import { useIsAdmin } from '../features/admin/api';
import { useAuth } from '../features/auth/auth-context';
import { DESKTOP, useMediaQuery } from '../lib/use-media-query';
import { ModeSwitch } from './ModeSwitch';
import { NAV } from './nav';

const BAR = 'bg-surface border-line sticky top-0 z-10 hidden border-b lg:block';
const ROW = 'mx-auto flex max-w-[85rem] items-center gap-8 px-10 py-3';

function Logo() {
  return (
    <Link to="/" className="text-ink flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="bg-brand text-brand-ink rounded-button cut font-score flex size-9 items-center justify-center text-xl font-bold"
      >
        C
      </span>
      <span className="font-display text-xl font-bold">Cricoraa</span>
    </Link>
  );
}

/** The computer's menu: the sections on the left, a new match and the account on the right. */
export function TopMenu() {
  const auth = useAuth();
  // Hidden on phones, so only a computer asks.
  const desktop = useMediaQuery(DESKTOP);
  const isAdmin = useIsAdmin(auth.status === 'signedIn' ? auth.user.id : null, desktop);
  const sections = [
    ...NAV.slice(0, 3),
    // On a computer only: the phone's bottom bar keeps to the scorer's sections.
    { to: '/blog', label: 'Blog', end: false },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', end: false }] : []),
  ];
  const account = NAV[3]!;
  return (
    <header className={BAR}>
      <div className={ROW}>
        <Logo />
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
          <span className="ml-auto">
            <ModeSwitch />
          </span>
          <Link
            to="/matches/new"
            className="bg-brand text-brand-ink rounded-button cut px-4 py-2 font-semibold"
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

/** The public pages' bar on a computer, for someone who isn't signed in. */
export function PublicBar() {
  return (
    <header className={BAR}>
      <div className={`${ROW} justify-between`}>
        <Logo />
        <Link to="/blog" className="text-ink-muted hover:text-ink ml-auto font-semibold">
          Blog
        </Link>
        <ModeSwitch />
        <Link
          to="/sign-in"
          className="border-line text-ink rounded-button border px-4 py-2 font-semibold"
        >
          Sign in
        </Link>
      </div>
    </header>
  );
}
