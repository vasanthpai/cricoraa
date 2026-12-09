import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme } from '@cricoraa/themes';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import { queryClient } from './lib/query-client';
import { startSync } from './lib/sync-client';
import { startTelemetry } from './lib/telemetry';
import { appTheme, rememberLinkTheme } from './lib/theme';
import './styles.css';

rememberLinkTheme(window.location.search);
applyTheme(document.documentElement, appTheme());

void startTelemetry();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
