import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { newTournament } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase');

test.setTimeout(90_000);

test('the Tournaments page lists your tournaments and everyone’s public ones', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('list'));
  // A name no other test uses, to find it among theirs.
  const name = `Lists Cup ${Date.now().toString(36)}`;
  const slug = await newTournament(page, name, ['Hawks', 'Owls']);
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();

  // Signed in: the user's own first, opening the organizer's screen.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Tournaments' })
    .click();
  await expect(page.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true');
  const mine = page.getByRole('region', { name: 'Your tournaments' });
  await expect(mine.getByRole('link', { name: new RegExp(name) })).toHaveAttribute(
    'href',
    /^\/tournaments\/[0-9a-f-]{36}$/,
  );
  await page.getByRole('button', { name: 'Finished' }).click();
  await expect(page).toHaveURL(/status=finished/);
  await expect(page.getByText('No tournaments fit these filters.')).toBeVisible();

  // A visitor finds it by name among the public ones, opening the public page.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto('/tournaments');
  await expect(visitor.getByRole('tab')).toHaveCount(0);
  await expect(visitor.getByRole('link', { name: 'New tournament' })).toHaveCount(0);
  await visitor.getByLabel('Tournament, ground or organizer').fill(name);
  await expect(visitor.getByRole('link', { name: new RegExp(name) })).toHaveAttribute(
    'href',
    `/t/${slug}`,
  );
  await visitorContext.close();
});
