import { expect, test } from '@playwright/test';
import { signInFromLink } from './support/invites';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test('team roles: the captain manages the squad, squads go final, the team is handed over', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  // The organizer types in both teams and a tournament, as organizers do today.
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await makeTeam(page, 'Tigers', ['Tarun', 'Tejas']);
  await makeTeam(page, 'Eagles', ['Kiran', 'Bilal']);
  const eaglesUrl = page.url();
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Roles Cup');
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of ['Eagles', 'Tigers']) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name: 'Roles Cup' })).toBeVisible();

  // Kiran joins Eagles with the squad link, and the organizer makes him captain.
  await page.goto(eaglesUrl);
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const squadLink = await page.getByLabel('Invite link').inputValue();
  const kiran = await signInFromLink(browser, request, squadLink, uniqueEmail('kiran'), {
    before: 'Join Eagles on Cricoraa?',
    after: 'Join Eagles?',
  });
  await kiran.getByRole('radio', { name: 'Kiran' }).check();
  await kiran.getByRole('checkbox', { name: /18 or older/ }).check();
  await kiran.getByRole('button', { name: 'Join Eagles' }).click();
  await expect(kiran.getByText('You', { exact: true })).toBeVisible();
  await expect(kiran.getByRole('form', { name: 'Add player' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit team' }).click();
  const edit = page.getByRole('form', { name: 'Edit team' });
  await edit.getByLabel('Captain').selectOption({ label: 'Kiran' });
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('You own this team')).toBeVisible();

  // As captain, Kiran manages the squad, but doesn't choose the captain or hand the team over.
  await kiran.reload();
  await expect(kiran.getByText('You captain this team')).toBeVisible();
  const addPlayer = kiran.getByRole('form', { name: 'Add player' });
  await addPlayer.getByLabel('Player name').fill('Dev');
  await addPlayer.getByRole('button', { name: 'Add player' }).click();
  await expect(kiran.getByRole('region', { name: 'Squad' }).getByText('Dev')).toBeVisible();
  await kiran.getByRole('button', { name: 'Edit team' }).click();
  const kiranEdit = kiran.getByRole('form', { name: 'Edit team' });
  await expect(kiranEdit.getByLabel('Home ground')).toBeVisible();
  await expect(kiranEdit.getByLabel('Captain')).toHaveCount(0);
  await kiranEdit.getByLabel('Home ground').fill('Maidan');
  await kiranEdit.getByRole('button', { name: 'Save' }).click();
  await expect(kiran.getByText('Maidan')).toBeVisible();
  await expect(kiran.getByRole('button', { name: /Hand over/ })).toHaveCount(0);
  await kiran.goto('/teams');
  await expect(
    kiran
      .getByRole('region', { name: 'Your teams' })
      .getByRole('link', { name: /Eagles.*Captain/ }),
  ).toBeVisible();

  // He picks Eagles' tournament squad, and only Eagles'.
  await kiran
    .getByRole('link', { name: /Eagles/ })
    .first()
    .click();
  await kiran
    .getByRole('region', { name: 'Tournaments' })
    .getByRole('link', { name: /Roles Cup/ })
    .click();
  const card = (name: string) =>
    kiran.getByRole('listitem').filter({ has: kiran.getByText(name, { exact: true }) });
  await expect(card('Tigers').getByRole('button', { name: 'Edit squad' })).toHaveCount(0);
  await card('Eagles').getByRole('button', { name: 'Edit squad' }).click();
  await card('Eagles').getByRole('checkbox', { name: 'Dev' }).check();
  await card('Eagles').getByRole('button', { name: 'Done' }).click();
  await expect(card('Eagles')).toContainText('3 players');

  // The organizer marks squads final: now only they can change them.
  await page.goto('/tournaments');
  await page.getByRole('link', { name: /Roles Cup/ }).click();
  await page.getByRole('tab', { name: /Teams/ }).click();
  await page.getByRole('button', { name: 'Mark squads final' }).click();
  await expect(page.getByText('Squads are final: only you can change them.')).toBeVisible();
  await kiran.reload();
  await expect(card('Eagles')).toContainText(
    'Squads are final. Ask the organizer to change yours.',
  );
  await expect(card('Eagles').getByRole('button', { name: 'Edit squad' })).toHaveCount(0);

  // The organizer hands Eagles over to its real owner.
  await page.goto(eaglesUrl);
  await page.getByRole('button', { name: 'Hand over the team…' }).click();
  const handOver = page.getByRole('region', { name: 'Hand over the team' });
  await handOver.getByRole('button', { name: 'Make a hand-over link' }).click();
  const ownerLink = await handOver.getByLabel('Hand-over link').inputValue();
  const owner = await signInFromLink(browser, request, ownerLink, uniqueEmail('owner'), {
    before: 'Take over Eagles on Cricoraa?',
    after: 'Take over Eagles?',
  });
  await owner.getByRole('button', { name: 'Take over Eagles' }).click();
  await expect(owner.getByRole('alert')).toHaveText('Team owners must be 18 or older.');
  await owner.getByRole('checkbox', { name: /18 or older/ }).check();
  await owner.getByRole('button', { name: 'Take over Eagles' }).click();
  await expect(owner.getByText('You own this team')).toBeVisible();
  await expect(owner.getByRole('button', { name: 'Edit team' })).toBeVisible();

  // The link worked once; the organizer no longer manages Eagles, and Kiran still captains it.
  await owner.goto(ownerLink);
  await expect(owner.getByRole('heading', { name: 'You own Eagles' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('You own this team')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit team' })).toHaveCount(0);
  await kiran.goto(eaglesUrl);
  await expect(kiran.getByText('You captain this team')).toBeVisible();
});
