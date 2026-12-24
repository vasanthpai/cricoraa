import { PlayerPage } from './features/players/PlayerPage';
import { lazy, Suspense } from 'react';
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { ErrorScreen } from './components/ErrorScreen';
import { Account } from './features/account/Account';
import { AccountDeleted, DeleteAccount } from './features/account/DeleteAccount';
import { AuthCallback } from './features/auth/AuthCallback';
import { useAuth } from './features/auth/auth-context';
import { RequireAuth } from './features/auth/RequireAuth';
import { SignIn } from './features/auth/SignIn';
import { LivePage } from './features/live/LivePage';
import { DemoScorer } from './features/scoring/DemoScorer';
import { ScoringScreen } from './features/scoring/ScoringScreen';
import { MatchPage } from './features/matches/MatchPage';
import { NewMatch } from './features/matches/NewMatch';
import { Privacy } from './features/privacy/Privacy';
import { JoinTeam } from './features/teams/JoinTeam';
import { TeamDetail } from './features/teams/TeamDetail';
import { PublicTournament } from './features/tournaments/PublicTournament';
import { TournamentSummary } from './features/tournaments/TournamentSummary';
import { EditDetails } from './features/tournaments/EditDetails';
import { EditStructure } from './features/tournaments/EditStructure';
import { NewTournament } from './features/tournaments/NewTournament';
import { StartFixture } from './features/tournaments/StartFixture';
import { TournamentPage } from './features/tournaments/TournamentPage';
import { Tournaments } from './features/tournaments/Tournaments';
import { Teams } from './features/teams/Teams';
import { useSiteSettings } from './lib/site-settings';
import { Home } from './routes/Home';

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

const router = createBrowserRouter([
  {
    // A crash on any screen shows a way back instead of a blank page, and is reported.
    errorElement: <ErrorScreen />,
    children: [
      { element: <HomeLayout />, children: [{ path: '/', element: <Home /> }] },
      { path: '/sign-in', element: <SignIn /> },
      { path: '/auth/callback', element: <AuthCallback /> },
      { path: '/demo', element: <DemoScorer /> },
      { path: '/privacy', element: <Privacy /> },
      { path: '/account-deleted', element: <AccountDeleted /> },
      // Public: anyone with the link follows the score, signed in or not.
      {
        element: <PublicLayout />,
        children: [
          { path: '/m/:matchId', element: <LivePage /> },
          { path: '/t/:slug', element: <PublicTournament /> },
          { path: '/t/:slug/summary', element: <TournamentSummary /> },
          { path: '/p/:playerId', element: <PlayerPage /> },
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
      { path: '/join/:token', element: <JoinTeam /> },
      {
        element: <RequireAuth />,
        children: [
          // Full screen: the bottom navigation would sit where the scorer's thumb taps.
          { path: '/matches/:matchId/score', element: <ScoringScreen /> },
          {
            element: <AppShell />,
            children: [
              { path: '/matches/new', element: <NewMatch /> },
              { path: '/matches/:matchId', element: <MatchPage /> },
              { path: '/teams', element: <Teams /> },
              { path: '/teams/:teamId', element: <TeamDetail /> },
              { path: '/tournaments', element: <Tournaments /> },
              { path: '/tournaments/new', element: <NewTournament /> },
              { path: '/tournaments/:tournamentId', element: <TournamentPage /> },
              { path: '/tournaments/:tournamentId/details', element: <EditDetails /> },
              { path: '/tournaments/:tournamentId/structure', element: <EditStructure /> },
              {
                path: '/tournaments/:tournamentId/fixtures/:matchId/start',
                element: <StartFixture />,
              },
              { path: '/account', element: <Account /> },
              { path: '/account/delete', element: <DeleteAccount /> },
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
