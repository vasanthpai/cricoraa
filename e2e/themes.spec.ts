import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

/** Waits for the page to show the theme (navigation and effects take a moment). */
const expectTheme = (page: Page, theme: string) =>
  expect(page.locator('html')).toHaveAttribute('data-theme', theme);
const expectMode = (page: Page, mode: string) =>
  expect(page.locator('html')).toHaveAttribute('data-mode', mode);

/** Lalit and Lokesh open for Lions; Tarun bowls. */
async function startInnings(page: Page) {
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
}

test('a ?theme= link previews another look', async ({ page }) => {
  // Broadcast is the default (ADR 0025).
  await page.goto('/');
  await expectTheme(page, 'broadcast');
  await page.goto('/?theme=matchday');
  await expectTheme(page, 'matchday');
  await page.goto('/?theme=broadcast&mode=dark');
  await expectTheme(page, 'broadcast');
  await expectMode(page, 'dark');
});

test("Broadcast follows the phone's light or dark setting", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/?theme=broadcast');
  await expectMode(page, 'dark');
  // The phone switches at sunset, say: the app follows without a reload.
  await page.emulateMedia({ colorScheme: 'light' });
  await expectMode(page, 'light');
});

test('the look is set before the app has loaded', async ({ page }) => {
  // With the app's code blocked, only the script in the page itself can set the look.
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/?theme=broadcast');
  await expectTheme(page, 'broadcast');
  await expectMode(page, 'dark');
});

test('the sun and moon button switches the mode and remembers it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/blog?theme=broadcast');
  await expectMode(page, 'light');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expectMode(page, 'dark');
  await page.reload();
  await expectMode(page, 'dark');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expectMode(page, 'light');
});

test('a theme with one mode has no sun and moon button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/blog?theme=floodlight');
  await expectTheme(page, 'floodlight');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to (dark|light) mode/ })).toHaveCount(0);
});

test.describe('with a match', () => {
  test.skip(!localSupabase, 'needs a local Supabase');

  test('Account lets a person pick light, dark or their phone', async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await signInWithCode(page, request, uniqueEmail('modes'));
    await page.goto('/account?theme=broadcast');
    const picker = page.getByRole('group', { name: 'Light or dark' });
    await expect(picker.getByRole('radio', { name: /Match my phone/ })).toBeChecked();
    await expectMode(page, 'dark');
    await picker.getByRole('radio', { name: /^Light/ }).check();
    await expectMode(page, 'light');
    await picker.getByRole('radio', { name: /Match my phone/ }).check();
    await expectMode(page, 'dark');
  });

  test('with Broadcast the sun button switches the scorer between light and dark', async ({
    page,
    request,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await signInWithCode(page, request, uniqueEmail('broadcast-scorer'));
    await setUpMatch(page);
    await page.goto(`${page.url()}?theme=broadcast`);
    await page.getByRole('link', { name: 'Start scoring' }).click();
    const sunlight = page.getByRole('button', { name: 'Sunlight mode' });
    await expect(sunlight).toHaveAttribute('aria-pressed', 'true');
    await expectTheme(page, 'broadcast');
    await expectMode(page, 'light');
    await sunlight.click();
    await expectTheme(page, 'broadcast');
    await expectMode(page, 'dark');
    await sunlight.click();
    await expectMode(page, 'light');

    // The TV look: the score sits in a padded panel and the wicket button is slanted.
    await startInnings(page);
    const panel = page.getByRole('region', { name: 'Score' }).locator('> div').first();
    await expect(panel).toHaveCSS('padding-top', '16px');
    await expect(page.getByRole('button', { name: 'WICKET' })).not.toHaveCSS('clip-path', 'none');
  });

  test('the scorer is light in sunlight, and the scorecard has squads, bench and info', async ({
    page,
    request,
  }) => {
    await signInWithCode(page, request, uniqueEmail('themes'));
    await setUpMatch(page, { bench: ['Lakshman', 'Tilak'] });
    // Floodlight has no light mode, so the scorer borrows Clubhouse in sunlight.
    await page.goto(`${page.url()}?theme=floodlight`);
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

    await startInnings(page);
    await page.getByRole('button', { name: 'Four' }).click();

    // The other themes keep their look: no panel padding, no slanted buttons.
    const panel = page.getByRole('region', { name: 'Score' }).locator('> div').first();
    await expect(panel).toHaveCSS('padding-top', '0px');
    await expect(page.getByRole('button', { name: 'WICKET' })).toHaveCSS('clip-path', 'none');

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
