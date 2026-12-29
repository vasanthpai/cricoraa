import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Realtime and edge functions');

test.setTimeout(90_000);

test('the streaming overlay shows the score, and a banner for a six as it happens', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('overlay'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  // OBS, as a Browser Source: a fresh browser, not signed in, at the size streams use.
  const obsContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const before = await obsContext.newPage();
  await before.goto(`/overlay/${matchId}`);
  const sheet = before.getByRole('region', { name: 'Before the match' });
  await expect(sheet).toContainText('won the toss and chose to');
  await expect(sheet).toContainText('Lalit');
  await expect(sheet).toContainText('Tarun');
  await before.close();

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

  const obs = await obsContext.newPage();
  await obs.goto(`/overlay/${matchId}`);
  const score = obs.getByRole('region', { name: 'Score' });
  await expect(score).toContainText('Lions 4/0');
  await expect(score).toContainText('Lalit');
  // The four was there before the overlay opened: old news, no banner.
  await expect(obs.getByRole('status')).toHaveCount(0);

  // Realtime can miss the first change on a freshly started server; the backup poll covers it.
  await page.getByRole('button', { name: 'Six' }).click();
  await expect(score).toContainText('Lions 10/0', { timeout: 45_000 });
  await expect(obs.getByRole('status')).toContainText('Lalit 10* (2)');
  await expect(score).toContainText('Partnership10 (2)');
  await obsContext.close();

  // The organizer finds the link on the match page.
  await page.goto(`/matches/${matchId}`);
  await page.getByText('Streaming overlay for OBS').click();
  await page.getByRole('radio', { name: 'Box in the corner' }).check();
  await page.getByLabel('Delay, in seconds').fill('20');
  await expect(page.getByText(`/overlay/${matchId}?layout=corner&delay=20`)).toBeVisible();
  await expect(page.locator('iframe[title="Overlay preview"]')).toHaveAttribute(
    'src',
    new RegExp(`/overlay/${matchId}\\?layout=corner&delay=20$`),
  );
});
