import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import { queryClient } from './lib/query-client';
import { startTelemetryWhenIdle } from './lib/telemetry';
import { applyAppLook, rememberLinkTheme, watchPhoneMode } from './lib/theme';
import './styles.css';

rememberLinkTheme(window.location.search);
// index.html has already set the look before the first paint; this keeps the app's own copy in step.
applyAppLook();
watchPhoneMode();

startTelemetryWhenIdle();
// Sends any balls still waiting from an earlier visit. Its own download: the outbox and engine
// aren't needed to show the first page.
void import('./lib/sync-client').then((sync) => sync.startSync());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
