import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test('create teams, fill a squad, rename, and it is all still there after a reload', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('teams'));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Teams' }).click();
  await expect(page.getByText('No teams yet')).toBeVisible();

  // The short name is suggested from the team name.
  const newTeam = page.getByRole('form', { name: 'New team' });
  await newTeam.getByLabel('Team name').fill('Royal Strikers');
  await expect(newTeam.getByLabel('Short name')).toHaveValue('RS');
  await newTeam.getByRole('button', { name: 'Add team' }).click();
  await expect(page.getByRole('heading', { name: /Royal Strikers/ })).toBeVisible();

  const addPlayer = page.getByRole('form', { name: 'Add player' });
  for (const [name, nickname] of [
    ['Ravi Kumar', 'Chotu'],
    ['Imran Shaikh', ''],
    ['Suresh Nair', ''],
  ] as const) {
    await addPlayer.getByLabel('Player name').fill(name);
    await addPlayer.getByLabel('Nickname (optional)').fill(nickname);
    await addPlayer.getByRole('button', { name: 'Add player' }).click();
    await expect(page.getByRole('region', { name: 'Squad' }).getByText(name)).toBeVisible();
    // Ready for the next player straight away.
    await expect(addPlayer.getByLabel('Player name')).toBeFocused();
  }

  // Edit a player, then remove one (with a confirm step).
  await page.getByRole('button', { name: 'Edit Imran Shaikh' }).click();
  await page
    .getByRole('form', { name: 'Edit Imran Shaikh' })
    .getByLabel('Name', { exact: true })
    .fill('Imran S');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Imran S', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Suresh Nair' }).click();
  await page.getByRole('button', { name: 'Remove Suresh Nair?' }).click();
  await expect(page.getByText('Suresh Nair', { exact: true })).toBeHidden();

  // Rename the team.
  await page.getByRole('button', { name: 'Edit team' }).click();
  const rename = page.getByRole('form', { name: 'Edit team' });
  await rename.getByLabel('Team name').fill('Royal Strikers XI');
  await rename.getByLabel('Short name').fill('RSX');
  await rename.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: /Royal Strikers XI/ })).toBeVisible();

  // A second team, then everything survives a reload.
  await page.getByRole('link', { name: '← Teams' }).click();
  await page.getByRole('form', { name: 'New team' }).getByLabel('Team name').fill('Warriors');
  await page.getByRole('button', { name: 'Add team' }).click();
  await expect(page.getByRole('heading', { name: /Warriors/ })).toBeVisible();

  await page.goto('/teams');
  await page.reload();
  const list = page.getByRole('region', { name: 'Your teams' });
  await expect(list.getByRole('link', { name: /Royal Strikers XI.*2 players/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /Warriors.*0 players/ })).toBeVisible();
});

test('a team name is required', async ({ page, request }) => {
  await signInWithCode(page, request, uniqueEmail('noname'));
  await page.goto('/teams');
  await page.getByRole('button', { name: 'Add team' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a team name.');
});
