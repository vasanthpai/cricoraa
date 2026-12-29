import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function open(page: Page, striker: string, nonStriker: string, bowler: string) {
  await region(page, 'Striker').getByRole('button', { name: striker }).click();
  await region(page, 'Non-striker').getByRole('button', { name: nonStriker }).click();
  await region(page, 'Opening bowler').getByRole('button', { name: bowler }).click();
  await tap(page, 'Start innings');
}

test('player of the match: the app suggests one, the scorer picks another', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('potm'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  // One over each: Lions 6 off the first ball, Tigers chase it with two sixes.
  await tap(page, 'Rain or end the match');
  const form = page.getByRole('form', { name: 'Change overs' });
  await form.getByLabel('Overs per innings').fill('1');
  await form.getByRole('button', { name: 'Save change' }).click();
  await open(page, 'Lalit', 'Lokesh', 'Tarun');
  await tap(page, 'Six, 6 runs');
  for (let i = 0; i < 5; i++) await tap(page, '0 runs');
  await open(page, 'Tarun', 'Tejas', 'Lalit');
  await tap(page, 'Six, 6 runs');
  await tap(page, 'Six, 6 runs');

  const card = region(page, 'Player of the match');
  await expect(card).toContainText('Suggested');
  // Tarun bowled five dots and hit the winning runs: the top impact, on the winning side.
  await expect(card).toContainText('Tarun');
  await card.getByRole('button', { name: 'Pick another' }).click();
  await card.getByRole('button', { name: /^Lalit/ }).click();
  await expect(card).toContainText('Lalit');
  await expect(page.getByRole('button', { name: 'Undo player of the match' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // On the match page, for everyone.
  await page.goto(`/matches/${matchId}`);
  await expect(page.getByRole('region', { name: 'Match score' })).toContainText(
    'Player of the match Lalit Lions',
  );
});
