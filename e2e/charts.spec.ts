import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('the Charts tab draws the match, says it in words and reads as a table', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('charts'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  // One over: a four, a six and four dots.
  await region(page, 'Striker').getByRole('button', { name: 'Lalit' }).click();
  await region(page, 'Non-striker').getByRole('button', { name: 'Lokesh' }).click();
  await region(page, 'Opening bowler').getByRole('button', { name: 'Tarun' }).click();
  await tap(page, 'Start innings');
  await tap(page, 'Four, 4 runs');
  await tap(page, 'Six, 6 runs');
  for (let i = 0; i < 4; i++) await tap(page, '0 runs');

  await page.goto(`/matches/${matchId}`);
  await page.getByRole('tab', { name: 'Charts' }).click();
  const worm = region(page, 'Worm · the score over by over');
  await expect(worm.getByRole('img', { name: /Lions 10\/0 in 1\.0 overs/ })).toBeVisible();
  await expect(region(page, 'Manhattan · runs in each over')).toContainText(
    'Best over for Lions: the 1st, 10 runs.',
  );
  await worm.getByRole('button', { name: 'Show as a table' }).click();
  await expect(worm.getByRole('row', { name: '1 10/0' })).toBeVisible();
  await expect(region(page, 'Partnerships')).toContainText('Lalit & Lokesh');
});
