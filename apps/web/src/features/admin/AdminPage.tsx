import { Link, NavLink, useParams } from 'react-router';
import { PAGE } from '../../components/page';
import { env } from '../../lib/env';
import { useAuth } from '../auth/auth-context';
import { BlogTab } from '../blog/BlogTab';
import { PostEditor } from '../blog/PostEditor';
import { useAdminAccess } from './api';
import { HealthTab } from './HealthTab';
import { MatchesTab } from './MatchesTab';
import { OverviewTab } from './OverviewTab';
import { PagesTab } from './PagesTab';
import { PromotionTab } from './PromotionTab';

const TABS = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/health', label: 'System health' },
  { to: '/admin/matches', label: 'Matches' },
  { to: '/admin/pages', label: 'Pages' },
  { to: '/admin/promotion', label: 'Promotion' },
  { to: '/admin/blog', label: 'Blog' },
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
      <header className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-bold">Admin</h1>
          <p className="text-ink-muted text-sm">
            {env.appEnv === 'production' ? 'Real users' : `Test data (${env.appEnv})`}
          </p>
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto">
          {TABS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to !== '/admin/blog'}
              className={({ isActive }) =>
                `rounded-tab shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${
                  isActive
                    ? 'bg-tab-on text-tab-on-ink border-tab-on-line'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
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
        ) : tab === 'pages' ? (
          <PagesTab />
        ) : tab === 'promotion' ? (
          <PromotionTab />
        ) : tab === 'blog' ? (
          postId ? (
            <PostEditor id={postId === 'new' ? null : postId} />
          ) : (
            <BlogTab />
          )
        ) : (
          <OverviewTab />
        ))}
    </main>
  );
}
