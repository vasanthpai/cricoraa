import { expect, type Page } from '@playwright/test';

const choose = (page: Page, name: string) =>
  page.getByRole('radio', { name, exact: true }).check({ force: true });

/**
 * Sets up a T5 match through the app: Lions v Tigers, 3 a side, no bowling limit. Lions win
 * the toss and bat. Leaves the browser on the match page.
 */
export async function setUpMatch(page: Page) {
  await page.goto('/matches/new');
  for (const team of ['Lions', 'Tigers']) {
    await page.getByLabel('New team name').fill(team);
    await page.getByRole('button', { name: '+ Add team' }).click();
    await expect(page.getByRole('option', { name: `${team} (0)` }).first()).toBeAttached();
  }
  await page.getByRole('button', { name: 'Next' }).click();

  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('3');
  await page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }).uncheck();
  await page.getByRole('button', { name: 'Next' }).click();

  for (const players of [
    ['Lalit', 'Lokesh', 'Liyakat'],
    ['Tarun', 'Tejas', 'Tanmay'],
  ]) {
    for (const name of players) {
      await page.getByLabel('Add a player to the squad').fill(name);
      await page.getByRole('button', { name: '+ Add player' }).click();
      await expect(page.getByRole('checkbox', { name })).toBeChecked();
    }
    await page.getByLabel('Captain').selectOption({ label: players[0]! });
    await page.getByRole('button', { name: 'Next' }).click();
  }

  await choose(page, 'Lions');
  await choose(page, 'Bat');
  await page.getByRole('button', { name: 'Create match' }).click();
  await expect(page.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
}
