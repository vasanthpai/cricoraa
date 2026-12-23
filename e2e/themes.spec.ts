import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

/** Waits for the page to show the theme (navigation and effects take a moment). */
const expectTheme = (page: Page, theme: string) =>
  expect(page.locator('html')).toHaveAttribute('data-theme', theme);

test('a ?theme= link previews another look', async ({ page }) => {
  await page.goto('/');
  await expectTheme(page, 'floodlight');
  await page.goto('/?theme=matchday');
  await expectTheme(page, 'matchday');
  // Broadcast has two modes; until the mode switch lands it opens in light.
  await page.goto('/?theme=broadcast');
  await expectTheme(page, 'broadcast');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
});

test.describe('with a match', () => {
  test.skip(!localSupabase, 'needs a local Supabase');

  test('the scorer is light in sunlight, and the scorecard has squads, bench and info', async ({
    page,
    request,
  }) => {
    await signInWithCode(page, request, uniqueEmail('themes'));
    await setUpMatch(page, { bench: ['Lakshman', 'Tilak'] });
    await expectTheme(page, 'floodlight');

    // Sunlight mode is on by default on the scoring screen, and can be switched off.
    await page.getByRole('link', { name: 'Start scoring' }).click();
    const sunlight = page.getByRole('button', { name: 'Sunlight mode' });
    await expect(sunlight).toHaveAttribute('aria-pressed', 'true');
    await expectTheme(page, 'clubhouse');
    await sunlight.click();
    await expect(sunlight).toHaveAttribute('aria-pressed', 'false');
    await expectTheme(page, 'floodlight');
    await sunlight.click();
    await expectTheme(page, 'clubhouse');

    await page
      .getByRole('region', { name: 'Striker', exact: true })
      .getByRole('button', { name: 'Lalit' })
      .click();
    await page
      .getByRole('region', { name: 'Non-striker' })
      .getByRole('button', { name: 'Lokesh' })
      .click();
    await page
      .getByRole('region', { name: 'Opening bowler' })
      .getByRole('button', { name: 'Tarun' })
      .click();
    await page.getByRole('button', { name: 'Start innings' }).click();
    await page.getByRole('button', { name: 'Four' }).click();

    // The current innings is open; it folds away and opens again.
    await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
    const innings = page.getByRole('region', { name: 'Lions innings' });
    const toggle = innings.getByRole('button', { name: /Lions innings/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(innings.getByRole('table', { name: 'Lions innings batting' })).toBeVisible();
    await expect(innings).toContainText('Yet to bat: Liyakat');
    await expect(innings).toContainText('(0.1 ov, RR 24.00)');
    await toggle.click();
    await expect(innings.getByRole('table', { name: 'Lions innings batting' })).toBeHidden();
    await toggle.click();
    await expect(innings.getByRole('table', { name: 'Lions innings batting' })).toBeVisible();

    // Squads: the XI as a table and the rest of the squad on the bench.
    await page.getByRole('tab', { name: 'Squads' }).click();
    await expect(page.getByRole('table', { name: 'Lions playing XI' }).getByRole('row')).toHaveText(
      ['#Playing XI', '1Lalit (c)', '2Liyakat', '3Lokesh'],
    );
    await expect(page.getByRole('list', { name: 'Lions bench' })).toHaveText('Lakshman');
    await expect(page.getByRole('list', { name: 'Tigers bench' })).toHaveText('Tilak');

    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.getByRole('region', { name: 'Match info' })).toContainText(
      'Lions won and chose to bat; Lions batted first',
    );

    // Leaving the scorer brings the app's own theme back.
    await page.getByRole('button', { name: 'Back to scoring' }).click();
    await page.getByRole('link', { name: '← Match' }).click();
    await expectTheme(page, 'floodlight');
  });
});
