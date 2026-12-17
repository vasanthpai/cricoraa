import { expect, test } from '@playwright/test';
import { signInFromLink } from './support/invites';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test('one team per player: a name warning for typed-in players, a refusal for one account', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  // Both teams typed in an Asha: the app can't tell if she is one person.
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await makeTeam(page, 'Tigers', ['Asha R.', 'Tarun']);
  const tigersUrl = page.url();
  await makeTeam(page, 'Lions', ['Asha R', 'Lalit']);
  const lionsUrl = page.url();
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Fair Cup');
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of ['Lions', 'Tigers']) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name: 'Fair Cup' })).toBeVisible();
  const cupUrl = page.url();

  // The organizer is warned, and decides.
  await page.getByRole('tab', { name: /Teams/ }).click();
  const tigers = page
    .getByRole('listitem')
    .filter({ has: page.getByText('Tigers', { exact: true }) });
  await tigers.getByRole('button', { name: 'Edit squad' }).click();
  const ashaInTigers = tigers.locator('label').filter({ hasText: 'Asha R.' });
  await expect(ashaInTigers).toContainText(
    'Same name in the Lions squad. Same person? Then tick only one.',
  );
  await expect(ashaInTigers.getByRole('checkbox')).toBeChecked();
  await expect(tigers.locator('label').filter({ hasText: 'Tarun' })).not.toContainText('Same name');

  // Asha signs up and claims her Lions record…
  await page.goto(lionsUrl);
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const lionsLink = await page.getByLabel('Invite link').inputValue();
  const asha = await signInFromLink(browser, request, lionsLink, uniqueEmail('asha'), {
    before: 'Join Lions on Cricoraa?',
    after: 'Join Lions?',
  });
  await asha.getByRole('radio', { name: 'Asha R' }).check();
  await asha.getByRole('checkbox', { name: /18 or older/ }).check();
  await asha.getByRole('button', { name: 'Join Lions' }).click();
  await expect(asha.getByText('You', { exact: true })).toBeVisible();

  // …then the Tigers one too: in Fair Cup that would make her play for both, so it's refused.
  await page.goto(tigersUrl);
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const tigersLink = await page.getByLabel('Invite link').inputValue();
  await asha.goto(tigersLink);
  await asha.getByRole('radio', { name: 'Asha R.' }).check();
  await asha.getByRole('checkbox', { name: /18 or older/ }).check();
  await asha.getByRole('button', { name: 'Join Tigers' }).click();
  await expect(asha.getByRole('alert')).toHaveText(
    "You already play for Lions in Fair Cup, so you can't also be this player. Ask the organizer to take one of them out of the tournament first.",
  );

  // Once the organizer takes the Tigers record out of Fair Cup, the claim goes through.
  await page.goto(cupUrl);
  await page.getByRole('tab', { name: /Teams/ }).click();
  await tigers.getByRole('button', { name: 'Edit squad' }).click();
  await tigers.locator('label').filter({ hasText: 'Asha R.' }).getByRole('checkbox').uncheck();
  await expect(tigers).toContainText('1 player');
  await asha.getByRole('button', { name: 'Join Tigers' }).click();
  await expect(asha.getByRole('region', { name: 'Squad' })).toContainText('You');
});
