import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { signInFromLink } from './support/invites';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const openAsNewPlayer = (
  browser: Browser,
  request: APIRequestContext,
  link: string,
  email: string,
) =>
  signInFromLink(browser, request, link, email, {
    before: 'Join Eagles on Cricoraa?',
    after: 'Join Eagles?',
  });

test('invite link: a player claims their name, a newcomer joins, the link stops', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(90_000);
  await signInWithCode(page, request, uniqueEmail('captain'));
  await makeTeam(page, 'Eagles', ['Asha', 'Bilal']);

  const invite = page.getByRole('region', { name: 'Invite players' });
  await invite.getByRole('button', { name: 'Make an invite link' }).click();
  const link = await invite.getByLabel('Invite link').inputValue();
  expect(link).toMatch(/\/join\/[A-Za-z0-9_-]{22}$/);

  // Asha was typed in by the team: she picks her name and keeps her record.
  const asha = await openAsNewPlayer(browser, request, link, uniqueEmail('asha'));
  const join = asha.getByRole('form', { name: 'Join the team' });
  await join.getByRole('button', { name: 'Join Eagles' }).click();
  await expect(join.getByRole('alert')).toHaveText('Pick your name, or “None of these”.');
  await join.getByRole('radio', { name: 'Asha' }).check();
  await join.getByRole('button', { name: 'Join Eagles' }).click();
  await expect(join.getByRole('alert')).toHaveText('Accounts are for players aged 18 or over.');
  await join.getByRole('checkbox', { name: /18 or older/ }).check();
  await join.getByRole('button', { name: 'Join Eagles' }).click();

  const ashaSquad = asha.getByRole('region', { name: 'Squad' });
  const ashaRow = ashaSquad.getByRole('listitem').filter({ hasText: 'Asha' });
  await expect(ashaRow).toContainText('You');
  // She edits her own details, and only hers.
  await expect(ashaSquad.getByRole('button', { name: 'Edit Bilal' })).toHaveCount(0);
  await ashaRow.getByRole('button', { name: 'Edit Asha' }).click();
  const edit = asha.getByRole('form', { name: 'Edit Asha' });
  await edit.getByLabel('Role').selectOption({ label: 'Bowler' });
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(ashaRow).toContainText('Bowler');
  // Opening the link again just says she's in.
  await asha.goto(link);
  await expect(asha.getByRole('heading', { name: 'You’re in the Eagles squad' })).toBeVisible();

  // A newcomer isn't on the list: "None of these", with a name and a role.
  const chetan = await openAsNewPlayer(browser, request, link, uniqueEmail('chetan'));
  const radios = chetan.getByRole('form', { name: 'Join the team' }).getByRole('radio');
  await expect(radios).toHaveCount(2); // Bilal, and None of these: Asha is taken.
  await chetan.getByRole('radio', { name: 'None of these' }).check();
  await chetan.getByLabel('Your name').fill('Chetan');
  await chetan.getByLabel('You play as').selectOption({ label: 'Wicketkeeper' });
  await chetan.getByRole('checkbox', { name: /18 or older/ }).check();
  await chetan.getByRole('button', { name: 'Join Eagles' }).click();
  await expect(
    chetan
      .getByRole('region', { name: 'Squad' })
      .getByRole('listitem')
      .filter({ hasText: 'Chetan' }),
  ).toContainText('You');
  await chetan.goto('/teams');
  await expect(
    chetan
      .getByRole('region', { name: 'Teams you play for' })
      .getByRole('link', { name: 'Eagles' }),
  ).toBeVisible();

  // The owner sees who joined; Asha's record is hers now, but a wrong claim can be undone.
  await page.reload();
  const squad = page.getByRole('region', { name: 'Squad' });
  const row = (name: string) => squad.getByRole('listitem').filter({ hasText: name });
  await expect(row('Asha')).toContainText('Joined');
  await expect(row('Chetan')).toContainText('Joined');
  await expect(row('Asha').getByRole('button', { name: 'Edit Asha' })).toHaveCount(0);
  await expect(row('Bilal').getByRole('button', { name: 'Edit Bilal' })).toBeVisible();
  await expect(invite).toContainText(/A link is working until/);

  // The link stops: anyone opening it is told to ask for a new one.
  await invite.getByRole('button', { name: 'Stop the link' }).click();
  await expect(invite.getByRole('button', { name: 'Make an invite link' })).toBeVisible();
  await chetan.goto(link);
  await expect(
    chetan.getByRole('heading', { name: 'This link to join Eagles has stopped working' }),
  ).toBeVisible();

  // Unlinking Asha's account gives the record back to the team.
  await row('Asha').getByRole('button', { name: 'Unlink Asha’s account' }).click();
  await row('Asha').getByRole('button', { name: 'Unlink Asha’s account?' }).click();
  await expect(row('Asha')).not.toContainText('Joined');
  await expect(row('Asha').getByRole('button', { name: 'Edit Asha' })).toBeVisible();
});
