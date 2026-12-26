import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase');

test('the next match starts from the same XI, or everyone, or nobody', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('xi'));
  // Lions played Lalit, Lokesh and Liyakat (captain Lalit); Lakshman sat out.
  await setUpMatch(page, { bench: ['Lakshman', 'Tilak'] });

  await page.goto('/matches/new');
  await page.getByLabel('Home team').selectOption({ label: 'Lions (4)' });
  await page.getByLabel('Away team').selectOption({ label: 'Tigers (4)' });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('radio', { name: 'T5', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('4');
  await page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }).uncheck();
  await page.getByRole('button', { name: 'Next' }).click();

  const quick = page.getByRole('group', { name: 'Quick picks' });
  const picked = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await expect(quick.getByRole('button')).toHaveText(['Same XI as last match', 'Select all']);

  await quick.getByRole('button', { name: 'Same XI as last match' }).click();
  for (const name of ['Lalit', 'Lokesh', 'Liyakat']) await expect(picked(name)).toBeChecked();
  await expect(picked('Lakshman')).not.toBeChecked();
  await expect(page.getByLabel('Captain').locator('option:checked')).toHaveText('Lalit');
  await expect(page.getByText('3 of 4 picked')).toBeVisible();
  await expect(quick.getByRole('button')).toHaveText(['Select all', 'Clear']);

  // Four in the squad, four a side: everyone, and the captain stays.
  await quick.getByRole('button', { name: 'Select all' }).click();
  await expect(picked('Lakshman')).toBeChecked();
  await expect(page.getByLabel('Captain').locator('option:checked')).toHaveText('Lalit');
  await expect(quick.getByRole('button')).toHaveText(['Same XI as last match', 'Clear']);

  await quick.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('0 of 4 picked')).toBeVisible();
  await expect(quick.getByRole('button')).toHaveText(['Same XI as last match', 'Select all']);
});
