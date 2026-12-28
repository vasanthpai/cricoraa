import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with edge functions');

test('a wrong toss and a wrong name in the XI are put right, and viewers see it', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(90_000);
  await signInWithCode(page, request, uniqueEmail('fix'));
  await setUpMatch(page, { bench: ['Latif', 'Tilak'] });
  const matchUrl = page.url();
  const region = (name: string) => page.getByRole('region', { name, exact: true });
  const pick = (form: string, name: string) =>
    page
      .getByRole('form', { name: form })
      .locator('label')
      .filter({ has: page.getByRole('radio', { name, exact: true }) })
      .click();

  // Someone is already watching when the mistakes are noticed.
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(new URL(matchUrl).pathname.replace('/matches/', '/m/'));
  await expect(viewer.getByText('The first innings hasn’t started yet.')).toBeVisible();

  // Tigers won the toss, not Lions, and chose to bowl: Lions still bat first.
  await page.getByRole('button', { name: 'Change the toss' }).click();
  await pick('Change the toss', 'Tigers');
  await pick('Change the toss', 'Bowl');
  await page.getByRole('button', { name: 'Save the toss' }).click();
  await expect(page.getByText('Tigers won the toss and chose to bowl.')).toBeVisible();

  // Latif plays, not Lalit, who was the captain.
  const swap = page.getByRole('form', { name: 'Swap a player' });
  await page.getByRole('button', { name: 'Swap a player' }).click();
  await swap.getByLabel('Player out').selectOption({ label: 'Lalit' });
  await expect(swap.getByText('so the new player becomes captain')).toBeVisible();
  await swap.getByLabel('Player in').selectOption({ label: 'Latif' });
  await swap.getByRole('button', { name: 'Swap the player' }).click();
  await expect(page.getByText('Latif is in the XI instead of Lalit.')).toBeVisible();
  await expect(region('Lions XI').getByRole('listitem')).toHaveText([
    'Latif (c)',
    'Liyakat',
    'Lokesh',
  ]);

  // Scoring offers the right names straight away.
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await expect(region('Striker').getByRole('button', { name: 'Lalit' })).toHaveCount(0);
  await region('Striker').getByRole('button', { name: 'Latif' }).click();
  await region('Non-striker').getByRole('button', { name: 'Lokesh' }).click();
  await region('Opening bowler').getByRole('button', { name: 'Tarun' }).click();
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(page.getByText('Lions 4/0')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // The viewer, whose page still had the old XI, sees Latif bat.
  await expect(
    viewer.getByRole('region', { name: 'Score', exact: true }).getByText('Latif'),
  ).toBeVisible({ timeout: 45_000 });

  // Now Lions have batted first, and Latif has played.
  await page.getByRole('link', { name: '← Match' }).click();
  await page.getByRole('button', { name: 'Change the toss' }).click();
  await pick('Change the toss', 'Bat');
  await page.getByRole('button', { name: 'Save the toss' }).click();
  await expect(page.getByRole('alert')).toContainText('Lions have already batted first');
  await page.getByRole('button', { name: 'Swap a player' }).click();
  await expect(swap.getByRole('option', { name: 'Latif (has played)' })).toBeDisabled();

  // Everyone can see what was corrected.
  await viewer.reload();
  await viewer.getByRole('tab', { name: 'Changes' }).click();
  const changes = viewer.getByRole('region', { name: 'Changes' });
  await expect(changes).toContainText('Toss corrected: it said Lions won and chose to bat');
  await expect(changes).toContainText('Latif replaced Lalit in the Lions XI');
});
