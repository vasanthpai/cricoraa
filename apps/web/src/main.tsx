import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme } from '@cricoraa/themes';
import { App } from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import './styles.css';

const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
applyTheme(document.documentElement, 'classic', prefersDark ? 'dark' : 'light');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
