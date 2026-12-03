import { createBrowserRouter, RouterProvider } from 'react-router';
import { Home } from './routes/Home';
import { DemoScorer } from './features/scoring/DemoScorer';

const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/demo', element: <DemoScorer /> },
]);

export function App() {
  return <RouterProvider router={router} />;
}
