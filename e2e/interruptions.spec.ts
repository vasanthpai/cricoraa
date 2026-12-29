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

test('rain: fewer overs, a new target, and a win against it', async ({ page, request }) => {
  await signInWithCode(page, request, uniqueEmail('rain'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();

  // Before the first ball: 5 overs become 2.
  await tap(page, 'Rain or end the match');
  const form = page.getByRole('form', { name: 'Change overs' });
  await expect(form.getByLabel('Target')).toHaveCount(0);
  await form.getByLabel('Overs per innings').fill('6');
  await expect(form).toContainText('at most 5 overs');
  await expect(form.getByRole('button', { name: 'Save change' })).toBeDisabled();
  await form.getByLabel('Overs per innings').fill('2');
  await expect(form).toContainText('Each side bats 2 overs.');
  await form.getByRole('button', { name: 'Save change' }).click();
  await expect(page.getByText('Reduced to 2 overs.')).toBeVisible();

  // More rain during the first innings: 1 over, so it ends after the over being bowled.
  await open(page, 'Lalit', 'Lokesh', 'Tarun');
  await tap(page, 'Six, 6 runs');
  await tap(page, 'Rain or end the match');
  await form.getByLabel('Overs per innings').fill('1');
  await expect(form).toContainText('Lions have 5 balls left. Tigers will also get 1 over.');
  await form.getByRole('button', { name: 'Save change' }).click();
  for (let i = 0; i < 5; i += 1) await tap(page, 'Four, 4 runs');
  await expect(page.getByText('Tigers need 27 to win in 1 over.')).toBeVisible();

  // The umpires set a lower target.
  await tap(page, 'Rain or end the match');
  await expect(form.getByLabel('Target')).toHaveValue('27');
  await form.getByLabel('Target').fill('10');
  await expect(form).toContainText('Tigers need 10 in 1 over.');
  await form.getByRole('button', { name: 'Save change' }).click();
  await page.getByRole('button', { name: 'Undo overs change' }).click();
  await expect(page.getByText('Tigers need 27 to win in 1 over.')).toBeVisible();
  await tap(page, 'Rain or end the match');
  await form.getByLabel('Target').fill('10');
  await form.getByRole('button', { name: 'Save change' }).click();

  await open(page, 'Tarun', 'Tejas', 'Lalit');
  await expect(region(page, 'Score')).toContainText('Need 10 off 6');
  await tap(page, 'Six, 6 runs');
  await tap(page, 'Four, 4 runs');
  await expect(page.getByText('Tigers won by 2 wickets with 4 balls left').first()).toBeVisible();
  // The server's replay agrees.
  await expect(page.getByText('✓ Synced')).toBeVisible();
});

test('early finishes: all out with a batter hurt, a side that gives up, and no result', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('early'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await open(page, 'Lalit', 'Lokesh', 'Tarun');
  await tap(page, 'Four, 4 runs');

  // Lokesh is hurt, Liyakat comes in, Lalit is out: only Lokesh could bat, and can't.
  await tap(page, 'More runs');
  await tap(page, 'Retire batter');
  await tap(page, 'Lokesh retired hurt');
  await expect(page.getByRole('button', { name: /all out/ })).toHaveCount(0);
  await region(page, 'Who comes in to bat?').getByRole('button', { name: 'Liyakat' }).click();
  await tap(page, 'WICKET');
  await region(page, 'Wicket').getByRole('radio', { name: 'Bowled' }).click();
  await page.getByRole('button', { name: /^OUT/ }).click();
  await tap(page, 'Nobody can come in: all out');
  await expect(page.getByText('Tigers need 5 to win.')).toBeVisible();

  // Tigers give up the chase; then it turns out to have been rain.
  await open(page, 'Tarun', 'Tejas', 'Lalit');
  await tap(page, 'Rain or end the match');
  const sheet = region(page, 'Rain or end the match');
  await expect(sheet.getByRole('button', { name: /declare/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Tigers give up the match' }).click();
  await expect(sheet).toContainText('The match ends: Lions won: Tigers conceded.');
  await sheet.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Lions won: Tigers conceded').first()).toBeVisible();

  await page.getByRole('button', { name: 'Undo end of innings' }).click();
  await tap(page, 'Rain or end the match');
  await sheet.getByRole('button', { name: /^No result/ }).click();
  await sheet.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('No result').first()).toBeVisible();
  await expect(page.getByText('✓ Synced')).toBeVisible();
});
