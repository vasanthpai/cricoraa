import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

// Choice buttons are radios hidden behind their labels.
const choose = (page: Page, name: string) =>
  page.getByRole('radio', { name, exact: true }).check({ force: true });

async function addPlayers(page: Page, names: string[]) {
  for (const name of names) {
    await page.getByLabel('Add a player to the squad').fill(name);
    await page.getByRole('button', { name: '+ Add player' }).click();
    await expect(page.getByRole('checkbox', { name })).toBeChecked();
  }
}

test('set up a T5 match with new teams and reach the match page', async ({ page, request }) => {
  await signInWithCode(page, request, uniqueEmail('match'));
  await page.getByRole('link', { name: 'New match' }).click();

  // Step 1: teams, created on the spot.
  await expect(page.getByRole('heading', { name: 'Teams' })).toBeVisible();
  for (const [team, slot] of [
    ['Lions', 'Home team'],
    ['Tigers', 'Away team'],
  ] as const) {
    await page.getByLabel('New team name').fill(team);
    await page.getByRole('button', { name: '+ Add team' }).click();
    await expect(page.getByLabel(slot).locator('option:checked')).toHaveText(`${team} (0)`);
  }
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 2: T5, changed to 3 players per side.
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('3');
  // Local rule: one bowler may bowl 2 overs, the rest 1.
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByLabel('Allowance 1: overs').fill('2');
  await expect(
    page.getByText('5 overs · 3 a side · 1 over per bowler (1 bowler up to 2)'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 3: home XI.
  await expect(page.getByRole('heading', { name: 'Lions XI' })).toBeVisible();
  await addPlayers(page, ['Lalit', 'Lokesh', 'Liyakat']);
  await expect(page.getByText('3 of 3 picked')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a captain.');
  await page.getByLabel('Captain').selectOption({ label: 'Lalit' });
  await page.getByLabel('Keeper').selectOption({ label: 'Lokesh' });
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 4: away XI.
  await expect(page.getByRole('heading', { name: 'Tigers XI' })).toBeVisible();
  await addPlayers(page, ['Tarun', 'Tejas', 'Tanmay']);
  await page.getByLabel('Captain').selectOption({ label: 'Tejas' });
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 5: toss. Tigers win and bowl, so Lions bat first.
  await choose(page, 'Tigers');
  await choose(page, 'Bowl');
  await expect(page.getByText('Lions bat first.')).toBeVisible();
  await page.getByLabel('Ground (optional)').fill('Shivaji Park');
  await page.getByRole('button', { name: 'Create match' }).click();

  // The match page.
  await expect(page.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  await expect(page.getByText('T5 (custom) · 5 overs · 3 a side')).toBeVisible();
  await expect(page.getByText('Tigers won the toss and chose to bowl.')).toBeVisible();
  const lions = page.getByRole('region', { name: 'Lions XI' });
  await expect(lions.getByRole('listitem')).toHaveText(['Lalit (c)', 'Liyakat', 'Lokesh (wk)']);

  // And it is listed at home.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(
    page.getByRole('region', { name: 'Your matches' }).getByRole('link', { name: /LIO v TIG/ }),
  ).toBeVisible();
});
