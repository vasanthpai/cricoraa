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
  await page.getByRole('main').getByRole('link', { name: 'New match' }).click();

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
  await page.getByRole('button', { name: '+ Let some bowlers bowl more' }).click();
  await expect(page.getByLabel('Row 1: up to how many overs')).toHaveValue('2');
  const everyOther = page.getByLabel('Every other bowler: up to how many overs');
  await expect(everyOther).toHaveValue('1');
  // Clearing the number to retype it keeps the limit on (it used to untick the box).
  await everyOther.fill('');
  await expect(
    page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }),
  ).toBeChecked();
  await expect(page.getByText('Enter up to how many overs a bowler can bowl.')).toBeVisible();
  await everyOther.fill('1');
  await expect(
    page.getByText('5 overs · 3 a side · 1 bowler up to 2 overs, others 1'),
  ).toBeVisible();
  // 5 overs need 4 bowlers, but only 3 play: the screen says so and won't go on.
  await expect(
    page.getByText('You need at least 4 bowlers, but a team has only 3 players.'),
  ).toBeVisible();
  await page.getByLabel('Row 1: how many bowlers').fill('2');
  await expect(
    page.getByText('5 overs = 2 bowlers × 2 + 1 bowler × 1. You need at least 3 bowlers.'),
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
  await expect(
    page.getByText('T5 (custom) · 5 overs · 3 a side · 2 bowlers up to 2 overs'),
  ).toBeVisible();
  await expect(page.getByText('Tigers won the toss and chose to bowl.')).toBeVisible();
  const lions = page.getByRole('region', { name: 'Lions XI' });
  await expect(lions.getByRole('listitem')).toHaveText(['Lalit (c)', 'Liyakat', 'Lokesh (wk)']);

  // And it is listed at home.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(
    page.getByRole('region', { name: 'Your matches' }).getByRole('link', { name: /LIO v TIG/ }),
  ).toBeVisible();
  // A computer has room for the user's tournaments too; a phone has them in the navigation.
  const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(page.getByRole('region', { name: 'Your tournaments' })).toHaveCount(desktop ? 1 : 0);
});

test('a team added while the list is still loading shows up', async ({ page, request }) => {
  await signInWithCode(page, request, uniqueEmail('slow-list'));
  // The first list is read before the team exists, and arrives after it was added.
  let first = true;
  await page.route(/\/rest\/v1\/teams\?/, async (route) => {
    if (route.request().method() !== 'GET' || !first) return route.continue();
    first = false;
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ response }).catch(() => undefined);
  });
  await page.goto('/matches/new');
  await page.getByLabel('New team name').fill('Lions');
  await page.getByRole('button', { name: '+ Add team' }).click();
  await expect(page.getByRole('option', { name: 'Lions (0)' }).first()).toBeAttached();
});
