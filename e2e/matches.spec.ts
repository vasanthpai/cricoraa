import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase');

test.setTimeout(90_000);

test('the Matches page lists your matches and everyone’s public ones', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('matches'));
  await setUpMatch(page);
  await page.waitForURL(/[0-9a-f-]{36}/);
  const matchId = /[0-9a-f-]{36}/.exec(page.url())![0];

  // Signed in: Matches in the menu, starting with the user's own.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Matches' })
    .click();
  await expect(page.getByRole('heading', { name: 'Matches' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(`a[href="/matches/${matchId}"]`)).toBeVisible();
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(page).toHaveURL(/status=live/);
  await expect(page.locator(`a[href="/matches/${matchId}"]`)).toBeHidden();
  await page.getByRole('button', { name: 'Not started' }).click();
  await expect(page.locator(`a[href="/matches/${matchId}"]`)).toBeVisible();

  // A visitor sees it among the public matches, linked to the live page, and can search.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto('/matches');
  await expect(visitor.getByRole('tab')).toHaveCount(0);
  await expect(visitor.locator(`a[href="/m/${matchId}"]`)).toBeVisible();
  await visitor.getByLabel('Team or player').fill('Tigers');
  await expect(visitor).toHaveURL(/q=Tigers/);
  await expect(visitor.locator(`a[href="/m/${matchId}"]`)).toBeVisible();
  await visitor.getByLabel('Team or player').fill('no team is called this');
  await expect(visitor.getByText('No matches fit these filters.')).toBeVisible();
  await visitorContext.close();
});
