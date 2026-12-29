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

/** A six and five dot balls: one over of 6 runs. */
async function sixThenDots(page: Page) {
  await tap(page, 'Six, 6 runs');
  for (let i = 0; i < 5; i++) await tap(page, '0 runs');
}

test('a tie: the scorer settles it with a coin toss, or a super over', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('tie'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();

  // One over each, to reach a tie quickly.
  await tap(page, 'Rain or end the match');
  const form = page.getByRole('form', { name: 'Change overs' });
  await form.getByLabel('Overs per innings').fill('1');
  await form.getByRole('button', { name: 'Save change' }).click();

  await open(page, 'Lalit', 'Lokesh', 'Tarun');
  await sixThenDots(page);
  await open(page, 'Tarun', 'Tejas', 'Lalit');
  await sixThenDots(page);

  // Scores level: the scorer is asked.
  const level = region(page, 'Scores level');
  await expect(level).toBeVisible();
  await level.getByRole('button', { name: 'Decide by coin toss' }).click();
  await level.getByRole('button', { name: 'Tigers' }).click();
  await expect(page.getByText('Tigers won on the coin toss').first()).toBeVisible();

  // Taken back, then a super over instead: Tigers batted second, so they bat first.
  await page.getByRole('button', { name: 'Undo coin toss' }).click();
  await level.getByRole('button', { name: 'Play a super over' }).click();
  await expect(page.getByText('Scores level: a super over. Tigers bat first.')).toBeVisible();
});
