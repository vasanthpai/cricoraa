import { expect, test } from '@playwright/test';

// The home pages for visitors (ADR 0026). `?home=` previews one, whatever the admin chose.

test('the organizer home page leads to a new tournament', async ({ page }) => {
  await page.goto('/?home=organizer');
  await expect(
    page.getByRole('heading', { level: 1, name: /Run the whole tournament from one phone/ }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /Cricoraa/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Try the demo scorer' })).toHaveCount(1);
  // Examples say so: nothing pretends to be a real match.
  await expect(page.getByRole('figure', { name: 'An example of a tournament page' })).toContainText(
    'EXAMPLE',
  );

  // The whole job, today and with Cricoraa; the "today" column is left out on a phone.
  const job = page.getByRole('table').filter({ hasText: 'With Cricoraa' });
  await expect(job.getByRole('row')).toHaveCount(7);
  const desktop = (page.viewportSize()?.width ?? 0) >= 768;
  await expect(job.getByRole('columnheader', { name: 'How it’s done today' })).toBeVisible({
    visible: desktop,
  });

  // Creating a tournament needs an account; signing in comes first.
  await page.getByRole('link', { name: 'Create a tournament' }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the phone tour is the home page until the admin picks another', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: /Score it. Share it. Settle it./ }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /Cricoraa/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Try the demo scorer' })).toHaveCount(1);
  // Four stops on the tour, each with an example screen that says so.
  for (const name of [
    'Big buttons. Every rule.',
    'One link for the whole group',
    'No more NRR arguments',
    'Stats that follow the player',
  ]) {
    await expect(page.getByRole('region', { name }).getByRole('figure')).toContainText(/example/i);
  }
  // Scoring needs an account; signing in comes first.
  await page.getByRole('link', { name: 'Start scoring free' }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
