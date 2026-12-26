import { Link, NavLink, useParams } from 'react-router';
import { PAGE } from '../../components/page';
import { env } from '../../lib/env';
import { useAuth } from '../auth/auth-context';
import { BlogTab } from '../blog/BlogTab';
import { PostEditor } from '../blog/PostEditor';
import { useAdminAccess, useAdminHealth } from './api';
import { healthLines } from './health';
import { HealthTab } from './HealthTab';
import { MatchesTab } from './MatchesTab';
import { OverviewTab } from './OverviewTab';
import { PagesTab } from './PagesTab';
import { PromotionTab } from './PromotionTab';
import { SiteTab } from './SiteTab';
import { TournamentsTab } from './TournamentsTab';

const TABS = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/health', label: 'System health' },
  { to: '/admin/matches', label: 'Matches' },
  { to: '/admin/tournaments', label: 'Tournaments' },
  { to: '/admin/pages', label: 'Pages' },
  { to: '/admin/promotion', label: 'Promotion' },
  { to: '/admin/blog', label: 'Blog' },
  { to: '/admin/site', label: 'Site' },
];

/** The admin panel (#75). Loaded only when opened; the database checks who is asking. */
export default function AdminPage() {
  const { tab, postId } = useParams();
  const auth = useAuth();
  const access = useAdminAccess(auth.status === 'signedIn' ? auth.user.id : null);

  if (access.data === false) {
    return (
      <main className={PAGE}>
        <p>This page is only for the people who run Cricoraa.</p>
        <Link to="/" className="text-brand font-semibold">
          Back home
        </Link>
      </main>
    );
  }

  return (
    <main className={PAGE}>
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-wrap items-end justify-between gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <div className="relative flex flex-col gap-2">
          <p className="border-panel-wicket text-panel-wicket font-display self-start border-2 px-2 py-0.5 text-sm font-bold tracking-wider uppercase">
            Admin only · {env.appEnv === 'production' ? 'real users' : `test data (${env.appEnv})`}
          </p>
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
            Admin
          </h1>
          <p className="text-panel-muted text-sm">
            How Cricoraa is doing, the tools to fix a match or hide a page, and the site’s look.
          </p>
        </div>
        {access.data && <HealthSummary />}
      </header>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* A row of tabs on a phone, a menu down the side on a computer. */}
        <nav
          aria-label="Admin"
          className="border-line flex gap-1 overflow-x-auto border-b lg:flex-col lg:border-b-0 lg:border-l-2"
        >
          {TABS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to !== '/admin/blog'}
              className={({ isActive }) =>
                `font-display shrink-0 border-b-2 px-3 py-2 font-bold tracking-wide uppercase lg:-ml-0.5 lg:border-b-0 lg:border-l-2 lg:px-4 ${
                  isActive
                    ? 'border-brand text-ink'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col gap-6">
          {access.isError && (
            <p role="alert" className="text-wicket">
              Couldn’t reach the server. Check your connection.
            </p>
          )}
          {access.data &&
            (tab === 'health' ? (
              <HealthTab />
            ) : tab === 'matches' ? (
              <MatchesTab />
            ) : tab === 'tournaments' ? (
              <TournamentsTab />
            ) : tab === 'pages' ? (
              <PagesTab />
            ) : tab === 'promotion' ? (
              <PromotionTab />
            ) : tab === 'site' ? (
              <SiteTab />
            ) : tab === 'blog' ? (
              postId ? (
                <PostEditor id={postId === 'new' ? null : postId} />
              ) : (
                <BlogTab />
              )
            ) : (
              <OverviewTab />
            ))}
        </div>
      </div>
    </main>
  );
}

/** One tag in the band: are the checks fine? It opens System health. */
function HealthSummary() {
  const health = useAdminHealth();
  if (!health.data) return null;
  const open = healthLines(health.data, health.dataUpdatedAt).filter(
    (line) => line.level === 'watch' || line.level === 'bad',
  );
  const bad = open.some((line) => line.level === 'bad');
  return (
    <Link
      to="/admin/health"
      className={`font-display relative px-3 py-1 text-sm font-bold tracking-wider uppercase ${
        open.length === 0
          ? 'bg-panel-four text-panel'
          : bad
            ? 'border-panel-wicket text-panel-wicket border-2'
            : 'bg-accent text-accent-ink'
      }`}
    >
      {open.length === 0 ? '✓ All checks fine' : `! ${open.length} need a look`}
    </Link>
  );
}
