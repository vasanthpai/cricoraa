import { lazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { ErrorScreen } from './components/ErrorScreen';
import { useAuth } from './features/auth/auth-context';
import { RequireAuth } from './features/auth/RequireAuth';
import { useSiteSettings } from './lib/site-settings';
import { Home } from './routes/Home';

/**
 * Each page is its own download, fetched when it is first opened, so the first visit loads only
 * the home page. The offline copy still stores every page except admin and blog (vite.config).
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return async () => ({ Component: (await load())[name] });
}

// Its own download, so scorers never fetch it (also left out of the offline copy, vite.config).
const AdminPage = lazy(() => import('./features/admin/AdminPage'));
// Readers' pages: their own download too, and not part of the offline copy.
const BlogIndex = lazy(() =>
  import('./features/blog/BlogPages').then((m) => ({ default: m.BlogIndex })),
);
const BlogPost = lazy(() =>
  import('./features/blog/BlogPages').then((m) => ({ default: m.BlogPost })),
);
const loading = <p className="text-ink-muted p-6">Loading…</p>;

/** Home is public, but signed-in users see it inside the app shell with the navigation. */
function HomeLayout() {
  const auth = useAuth();
  return auth.status === 'signedIn' ? <AppShell /> : <Outlet />;
}

/** Signed in: the app with its menu. Signed out: the public pages' bar. */
function ShellOrPublic() {
  const auth = useAuth();
  return auth.status === 'signedIn' ? <AppShell /> : <PublicLayout />;
}

const router = createBrowserRouter([
  {
    // A crash on any screen shows a way back instead of a blank page, and is reported.
    errorElement: <ErrorScreen />,
    children: [
      {
        element: <HomeLayout />,
        children: [{ path: '/', element: <Home /> }],
      },
      // Anyone's lists of public matches and tournaments; signed in, also their own, inside the
      // app's menu.
      {
        element: <ShellOrPublic />,
        children: [
          {
            path: '/matches',
            lazy: page(() => import('./features/matches/MatchesPage'), 'MatchesPage'),
          },
          {
            path: '/tournaments',
            lazy: page(() => import('./features/tournaments/Tournaments'), 'Tournaments'),
          },
        ],
      },
      { path: '/sign-in', lazy: page(() => import('./features/auth/SignIn'), 'SignIn') },
      {
        path: '/auth/callback',
        lazy: page(() => import('./features/auth/AuthCallback'), 'AuthCallback'),
      },
      { path: '/demo', lazy: page(() => import('./features/scoring/DemoScorer'), 'DemoScorer') },
      // For OBS, over the camera: no bar or footer, a see-through background.
      {
        path: '/overlay/:matchId',
        lazy: page(() => import('./features/overlay/OverlayPage'), 'OverlayPage'),
      },
      // A TV or projector at the ground, and the posters printed for it: no bar or footer.
      {
        path: '/screen/:matchId',
        lazy: page(() => import('./features/screen/ScreenPage'), 'ScreenPage'),
      },
      {
        path: '/m/:matchId/card',
        lazy: page(() => import('./features/screen/Printables'), 'MatchCard'),
      },
      {
        path: '/t/:slug/poster',
        lazy: page(() => import('./features/screen/Printables'), 'TournamentPoster'),
      },
      { path: '/privacy', lazy: page(() => import('./features/privacy/Privacy'), 'Privacy') },
      {
        path: '/account-deleted',
        lazy: page(() => import('./features/account/DeleteAccount'), 'AccountDeleted'),
      },
      // Public: anyone with the link follows the score, signed in or not.
      {
        element: <PublicLayout />,
        children: [
          { path: '/m/:matchId', lazy: page(() => import('./features/live/LivePage'), 'LivePage') },
          {
            path: '/t/:slug',
            lazy: page(() => import('./features/tournaments/PublicTournament'), 'PublicTournament'),
          },
          {
            path: '/t/:slug/summary',
            lazy: page(
              () => import('./features/tournaments/TournamentSummary'),
              'TournamentSummary',
            ),
          },
          {
            path: '/p/:playerId',
            lazy: page(() => import('./features/players/PlayerPage'), 'PlayerPage'),
          },
          {
            path: '/blog',
            element: (
              <Suspense fallback={loading}>
                <BlogIndex />
              </Suspense>
            ),
          },
          {
            path: '/blog/:slug',
            element: (
              <Suspense fallback={loading}>
                <BlogPost />
              </Suspense>
            ),
          },
        ],
      },
      // Public, so the team's name shows before signing in; joining needs an account.
      { path: '/join/:token', lazy: page(() => import('./features/teams/JoinTeam'), 'JoinTeam') },
      {
        element: <RequireAuth />,
        children: [
          // Full screen: the bottom navigation would sit where the scorer's thumb taps.
          {
            path: '/matches/:matchId/score',
            lazy: page(() => import('./features/scoring/ScoringScreen'), 'ScoringScreen'),
          },
          {
            element: <AppShell />,
            children: [
              {
                path: '/matches/new',
                lazy: page(() => import('./features/matches/NewMatch'), 'NewMatch'),
              },
              {
                path: '/matches/:matchId',
                lazy: page(() => import('./features/matches/MatchPage'), 'MatchPage'),
              },
              { path: '/teams', lazy: page(() => import('./features/teams/Teams'), 'Teams') },
              {
                path: '/teams/:teamId',
                lazy: page(() => import('./features/teams/TeamDetail'), 'TeamDetail'),
              },
              {
                path: '/tournaments/new',
                lazy: page(() => import('./features/tournaments/NewTournament'), 'NewTournament'),
              },
              {
                path: '/tournaments/:tournamentId',
                lazy: page(() => import('./features/tournaments/TournamentPage'), 'TournamentPage'),
              },
              {
                path: '/tournaments/:tournamentId/details',
                lazy: page(() => import('./features/tournaments/EditDetails'), 'EditDetails'),
              },
              {
                path: '/tournaments/:tournamentId/structure',
                lazy: page(() => import('./features/tournaments/EditStructure'), 'EditStructure'),
              },
              {
                path: '/tournaments/:tournamentId/fixtures/:matchId/start',
                lazy: page(() => import('./features/tournaments/StartFixture'), 'StartFixture'),
              },
              {
                path: '/account',
                lazy: page(() => import('./features/account/Account'), 'Account'),
              },
              {
                path: '/account/delete',
                lazy: page(() => import('./features/account/DeleteAccount'), 'DeleteAccount'),
              },
              {
                path: '/admin/:tab?',
                element: (
                  <Suspense fallback={<p className="text-ink-muted p-6">Loading…</p>}>
                    <AdminPage />
                  </Suspense>
                ),
              },
              {
                path: '/admin/:tab/:postId',
                element: (
                  <Suspense fallback={<p className="text-ink-muted p-6">Loading…</p>}>
                    <AdminPage />
                  </Suspense>
                ),
              },
            ],
          },
        ],
      },
    ],
  },
]);

export function App() {
  // The admin's theme and home page, for every screen (ADR 0026).
  useSiteSettings();
  return <RouterProvider router={router} />;
}
