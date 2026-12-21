import { expect, test } from '@playwright/test';
import { signInFromLink } from './support/invites';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test('the organizer hands the tournament and its teams to someone else', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await makeTeam(page, 'Lions', ['Lalit', 'Lokesh']);
  await makeTeam(page, 'Tigers', ['Tarun', 'Tejas']);
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Baton Cup');
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of ['Lions', 'Tigers']) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name: 'Baton Cup' })).toBeVisible();
  await page.getByRole('button', { name: 'Make fixtures' }).click();

  await page.getByRole('button', { name: 'Hand over the tournament…' }).click();
  const panel = page.getByRole('region', { name: 'Hand over the tournament' });
  await panel.getByRole('checkbox', { name: /Hand over my teams too/ }).check();
  await panel.getByRole('button', { name: 'Make a hand-over link' }).click();
  const link = await panel.getByLabel('Hand-over link').inputValue();
  await expect(panel.getByText('Your teams go with it: Lions, Tigers.')).toBeVisible();

  const next = await signInFromLink(browser, request, link, uniqueEmail('next'), {
    before: 'Take over Baton Cup on Cricoraa?',
    after: 'Take over Baton Cup?',
  });
  await expect(next.getByText('These teams become yours too: Lions, Tigers.')).toBeVisible();
  await next.getByRole('button', { name: 'Take over Baton Cup' }).click();
  await expect(next.getByRole('alert')).toHaveText('Organizers must be 18 or older.');
  await next.getByRole('checkbox', { name: 'I’m 18 or older' }).check();
  await next.getByRole('button', { name: 'Take over Baton Cup' }).click();

  // They run it now: the organizer's controls, the tournament and the teams are theirs.
  await expect(next.getByRole('link', { name: 'Edit details' })).toBeVisible();
  await expect(next.getByRole('button', { name: 'Scorer link' }).first()).toBeVisible();
  await next.goto('/teams');
  await expect(next.getByRole('link', { name: /Lions/ })).toBeVisible();

  // The old organizer sees it like anyone else, and the link is used up.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Baton Cup' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Hand over/ })).toHaveCount(0);
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'This link to take over Baton Cup has been used' }),
  ).toBeVisible();
});
