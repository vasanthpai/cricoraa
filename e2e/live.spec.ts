import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Realtime and edge functions');

test.setTimeout(90_000);

test('a viewer without an account follows the live score as balls are scored', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('live'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  // Someone the scorer sent the link to: a fresh browser, not signed in.
  const viewerContext = await browser.newContext();
  const viewer = await viewerContext.newPage();
  await viewer.goto(`/m/${matchId}`);
  await expect(viewer.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  await expect(viewer.getByRole('region', { name: 'Match score' })).toContainText('Quick match');
  await expect(viewer.getByRole('button', { name: 'Share' })).toBeVisible();

  await page
    .getByRole('region', { name: 'Striker', exact: true })
    .getByRole('button', { name: 'Lalit' })
    .click();
  await page
    .getByRole('region', { name: 'Non-striker' })
    .getByRole('button', { name: 'Lokesh' })
    .click();
  await page
    .getByRole('region', { name: 'Opening bowler' })
    .getByRole('button', { name: 'Tarun' })
    .click();
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four' }).click();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // A freshly started local Realtime server can miss the very first change while it sets up
  // replication; the page's 30-second backup poll covers that, as it would for a dropped
  // connection. Once Realtime is running, each ball arrives well before the poll could.
  await expect(
    viewer.getByRole('region', { name: 'Match score' }).getByText('Lions 4/0'),
  ).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(
    viewer.getByRole('region', { name: 'Match score' }).getByText('Lions 5/0'),
  ).toBeVisible({ timeout: 10_000 });

  // The live page opens on the commentary, its first tab, newest ball first.
  const desktop = (viewer.viewportSize()?.width ?? 0) >= 1024;
  const tabs = viewer.getByRole('tablist', { name: 'Scorecard view' }).getByRole('tab');
  await expect(tabs.first()).toHaveText('Commentary');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(
    viewer.getByRole('list', { name: 'Commentary' }).getByRole('listitem').first(),
  ).toContainText('1 run');
  await expect(viewer.getByRole('link', { name: 'Sign in' })).toHaveCount(desktop ? 1 : 0);

  // Names open player pages here, but never on the scoring screen.
  await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
  await expect(page.getByRole('table', { name: /batting/ })).toContainText('Lalit');
  await expect(page.getByRole('link', { name: 'Lalit' })).toHaveCount(0);
  await viewer.getByRole('tab', { name: 'Scorecard' }).click();
  await viewer.getByRole('link', { name: 'Lalit', exact: true }).click();
  await expect(viewer.getByRole('heading', { name: 'Lalit', level: 1 })).toBeVisible();

  // A link to a match that doesn't exist (or is private) shows nothing about it.
  await viewer.goto('/m/00000000-0000-4000-8000-000000000000');
  await expect(viewer.getByRole('heading', { name: 'This page isn’t available' })).toBeVisible();
  await viewerContext.close();
});
