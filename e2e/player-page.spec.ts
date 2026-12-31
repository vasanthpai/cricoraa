import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with edge functions');

test('a player page: details, team, career figures and recent form, for anyone', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(90_000);
  await signInWithCode(page, request, uniqueEmail('player-page'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const region = (name: string) => page.getByRole('region', { name, exact: true });
  await region('Striker').getByRole('button', { name: 'Lalit' }).click();
  await region('Non-striker').getByRole('button', { name: 'Lokesh' }).click();
  await region('Opening bowler').getByRole('button', { name: 'Tarun' }).click();
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await page.getByRole('button', { name: 'Six, 6 runs', exact: true }).click();
  await expect(page.getByText('10/0').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // From the squad, a name opens the player's page.
  await page.goto('/teams');
  await page.getByRole('link', { name: /Lions/ }).first().click();
  await page.getByRole('link', { name: 'Lalit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lalit', level: 1 })).toBeVisible();
  const playerUrl = page.url();
  expect(playerUrl).toMatch(/\/p\/[0-9a-f-]{36}$/);

  const check = async (viewer: typeof page) => {
    await expect(viewer.getByRole('region', { name: 'Teams' })).toContainText('Lions');
    const batting = viewer.getByRole('region', { name: 'Batting' });
    await expect(batting.getByRole('definition').nth(3)).toHaveText('10');
    await expect(batting).toContainText('Strike rate500.0');
    await expect(viewer.getByRole('region', { name: 'Recent form' })).toContainText(
      '10* (2)v Tigers',
    );
  };
  // "Synced" can still be showing from the four while the six is on its way: reload until both
  // balls are on the server.
  await expect(async () => {
    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Batting' }).getByRole('definition').nth(3),
    ).toHaveText('10', { timeout: 1_000 });
  }).toPass();
  await check(page);

  // Badges still to earn, and a season card to share in either size.
  const badges = page.getByRole('region', { name: 'Badges' });
  await expect(badges).toContainText('0 of 9 earned');
  await expect(badges).toContainText('First fifty');
  await expect(badges).toContainText('Best so far 10');
  await page
    .getByRole('region', { name: 'Cards to share' })
    .getByRole('button', { name: /Season \d{4}/ })
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('img', { name: /Lalit: Season \d{4}/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Square 1:1' }).click();
  await expect(sheet.getByRole('button', { name: 'Square 1:1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const square = sheet.getByRole('img', { name: /Lalit: Season \d{4}/ });
  await expect(square).toBeVisible();
  expect(await square.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(1080);
  await sheet.getByRole('button', { name: 'Close' }).click();

  // Signed out, on another phone: the match is public, so the figures are the same.
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(new URL(playerUrl).pathname);
  await expect(viewer.getByRole('heading', { name: 'Lalit', level: 1 })).toBeVisible();
  await check(viewer);
  // A bowler's page has bowling figures and no batting.
  await page.goto('/teams');
  await page
    .getByRole('link', { name: /Tigers/ })
    .first()
    .click();
  await page.getByRole('link', { name: 'Tarun', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Bowling' })).toContainText('Best0/10');
  await expect(page.getByRole('region', { name: 'Batting' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Recent form' })).toContainText('0/10 (0.2)');

  // Picked, but yet to bat: not the same as never having played.
  await page.goto('/teams');
  await page.getByRole('link', { name: /Lions/ }).first().click();
  await page.getByRole('link', { name: 'Liyakat', exact: true }).click();
  await expect(page.getByText('In the XI for 1 match, but yet to bat')).toBeVisible();
});
