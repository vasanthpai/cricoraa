import { expect, test } from '@playwright/test';
import { expectAccessible } from './support/axe';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';
import { newTournament } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase');

// Both themes: contrast is checked against what the phone shows.
for (const colorScheme of ['light', 'dark'] as const) {
  test(`public pages are accessible (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of ['/', '/sign-in', '/matches', '/tournaments', '/blog', '/privacy']) {
      await page.goto(path);
      // Lists filled in, so their rows are checked too.
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('main')).toBeVisible();
      await expectAccessible(page, `${path} (${colorScheme})`);
    }
  });

  test(`scoring and organizing are accessible (${colorScheme})`, async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    await signInWithCode(page, request, uniqueEmail(`a11y-${colorScheme}`));
    await setUpMatch(page);
    await page.waitForURL(/[0-9a-f-]{36}/);
    const matchId = /[0-9a-f-]{36}/.exec(page.url())![0];
    await expectAccessible(page, 'the match page');

    await page.getByRole('link', { name: 'Start scoring' }).click();
    await expectAccessible(page, 'choosing the openers');
    const pick = (group: string, name: string) =>
      page.getByRole('region', { name: group, exact: true }).getByRole('button', { name }).click();
    await pick('Striker', 'Lalit');
    await pick('Non-striker', 'Lokesh');
    await pick('Opening bowler', 'Tarun');
    await page.getByRole('button', { name: 'Start innings' }).click();
    await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
    await expectAccessible(page, 'the scoring screen');

    await page.goto(`/m/${matchId}`);
    await expect(page.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
    await expectAccessible(page, 'the live page');

    await page.goto('/teams');
    await expectAccessible(page, 'the teams list');
    await page.getByRole('link', { name: /Lions/ }).first().click();
    await expect(page.getByRole('region', { name: 'Squad' })).toBeVisible();
    await expectAccessible(page, 'a team page');

    const name = `Access Cup ${colorScheme}`;
    const slug = await newTournament(page, name, ['Hawks', 'Owls']);
    await expectAccessible(page, 'a new tournament');
    await page.getByRole('button', { name: 'Create tournament' }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expectAccessible(page, 'the organizer’s tournament page');
    await page.goto(`/t/${slug}`);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expectAccessible(page, 'the public tournament page');
    await page.goto('/account');
    await expectAccessible(page, 'the account page');
  });
}
