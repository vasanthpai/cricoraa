import { expect, test } from '@playwright/test';

test.describe('demo scorer', () => {
  test('home page links to the demo', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Cricoraa' })).toBeVisible();
    await page.getByRole('link', { name: 'Try the demo scorer' }).click();
    await expect(page).toHaveURL(/\/demo$/);
  });

  test('scores a boundary, a wide and undoes the wide', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('button', { name: '4', exact: true }).click();
    await expect(page.getByText('4/0')).toBeVisible();

    await page.getByRole('button', { name: 'Wide' }).click();
    await expect(page.getByText('5/0')).toBeVisible();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('4/0')).toBeVisible();
  });

  test('records a wicket', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('button', { name: 'Wicket (bowled)' }).click();
    await expect(page.getByText('0/1')).toBeVisible();
  });
});
