import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * The robot scorer (e2e/robot): real matches tapped into the scoring screen on a phone-sized
 * browser. Long tests, so one retry-free run with a few in parallel.
 */
export default defineConfig({
  ...base,
  testDir: './e2e/robot',
  testIgnore: undefined,
  retries: 0,
  workers: process.env.CI ? 3 : 1,
  projects: [{ name: 'mobile-chrome', use: { ...devices['Pixel 7'] } }],
});
