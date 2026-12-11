import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests. Locally they start the built app with `vite preview`.
 * Smoke tests after a deploy set BASE_URL to the staging or production URL instead.
 */
const baseURL = process.env.BASE_URL ?? 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e',
  // The robot scorer is slow and has its own config: pnpm test:robot.
  testIgnore: 'robot/**',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'pnpm --filter @cricoraa/web preview --host 127.0.0.1',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
      },
});
