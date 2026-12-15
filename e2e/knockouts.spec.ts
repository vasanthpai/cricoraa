import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { newTournament, placeTeams, recordWithoutPlay } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const card = (page: Page, text: string | RegExp) =>
  page.getByRole('listitem').filter({ hasText: text });
const picked = (page: Page, label: string) =>
  page.getByRole('form', { name: 'Confirm the teams' }).getByLabel(label).locator('option:checked');

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish tournament' }).click();
  await page.getByRole('button', { name: 'Tap again to finish' }).click();
}

test('groups, then semi-finals, a final and champions', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  const slug = await newTournament(page, 'Knockout Cup', ['Lions', 'Tigers', 'Eagles', 'Panthers']);
  await page.getByRole('radio', { name: /^Groups and knockouts/ }).check();
  const knockouts = page.getByRole('listitem', { name: 'Stage 2' });
  await knockouts.getByRole('checkbox', { name: 'Match for third place' }).check();
  await expect(knockouts.getByLabel('If a match is tied')).toHaveValue('superOver');
  await page.getByRole('button', { name: 'Create tournament' }).click();

  // The bracket is there from the start, and its matches can have a date and ground already.
  await expect(card(page, 'Winner Group A v Runner-up Group B')).toBeVisible();
  const final = card(page, /^Final/);
  await final.getByRole('button', { name: 'Set date and ground' }).click();
  await page.getByLabel('Ground', { exact: true }).fill('City Stadium');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(final.getByText('City Stadium')).toBeVisible();

  await page.getByRole('button', { name: 'Put teams in groups' }).click();
  await placeTeams(page, { 'Group A': ['Lions', 'Tigers'], 'Group B': ['Eagles', 'Panthers'] });
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await recordWithoutPlay(page, card(page, 'Match 1 · Group A'), 'Lions');
  await expect(page.getByRole('form', { name: 'Confirm the teams' })).toHaveCount(0);
  await recordWithoutPlay(page, card(page, 'Match 2 · Group B'), 'Eagles');

  // Filled in from the tables; a team can't be in twice.
  const confirm = page.getByRole('form', { name: 'Confirm the teams' });
  await expect(picked(page, 'Winner Group A')).toHaveText('Lions');
  await expect(picked(page, 'Runner-up Group B')).toHaveText('Panthers');
  await confirm.getByLabel('Winner Group B').selectOption({ label: 'Lions' });
  await confirm.getByRole('button', { name: 'Confirm and make the matches' }).click();
  await expect(confirm.getByRole('alert')).toHaveText('Lions is picked twice.');
  await confirm.getByLabel('Winner Group B').selectOption({ label: 'Eagles' });
  await confirm.getByRole('button', { name: 'Confirm and make the matches' }).click();

  // Rained off: the group winner goes through. The other semi-final has a winner.
  const semi1 = card(page, 'Match 3 · Semi-final 1');
  await recordWithoutPlay(page, semi1, null);
  await expect(semi1.getByText('Lions go through: placed higher in Group stage.')).toBeVisible();
  await expect(page.getByRole('form', { name: 'Confirm Final' })).toHaveCount(0);
  await recordWithoutPlay(page, card(page, 'Match 4 · Semi-final 2'), 'Tigers');
  await expect(card(page, 'Third-place match').getByText('Panthers v Eagles')).toBeVisible();
  await page
    .getByRole('form', { name: 'Confirm Final' })
    .getByRole('button', { name: 'Confirm and make the match' })
    .click();

  // The match takes over the date and ground planned for it.
  const madeFinal = card(page, 'Match 5 · Final');
  await expect(madeFinal.getByText('Lions v Tigers')).toBeVisible();
  await expect(madeFinal.getByText(/City Stadium/)).toBeVisible();
  await recordWithoutPlay(page, madeFinal, 'Tigers');
  await finish(page);
  await expect(page.getByText('Champions: Tigers')).toBeVisible();

  await page.goto(`/t/${slug}`);
  await expect(page.getByText('Champions: Tigers')).toBeVisible();
  await expect(card(page, 'Match 5 · Final')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set date and ground' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
});

test('a straight knockout: draw, rain, and the organizer decides', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await newTournament(page, 'Open Cup', ['Lions', 'Tigers', 'Eagles']);
  await page.getByRole('radio', { name: /^Straight knockout/ }).check();
  await expect(page.getByText(/you decide who goes through/)).toBeVisible();
  await page.getByRole('button', { name: 'Create tournament' }).click();

  // No groups, so no points table. Nobody is picked until the draw.
  await expect(page.getByRole('heading', { name: 'Open Cup' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Fixtures', 'Stats', /Teams/]);
  const confirm = page.getByRole('form', { name: 'Confirm the teams' });
  await confirm.getByRole('button', { name: 'Confirm and make the matches' }).click();
  await expect(confirm.getByRole('alert')).toHaveText('Choose a team for every place.');
  await confirm.getByRole('button', { name: 'Draw at random' }).click();
  await expect(confirm.getByRole('button', { name: 'Draw again' })).toBeVisible();
  // By hand, for a known draw: Lions skip the semi-final.
  for (const [i, team] of ['Lions', 'Tigers', 'Eagles'].entries()) {
    await confirm.getByLabel(`Team ${i + 1}`).selectOption({ label: team });
  }
  await confirm.getByRole('button', { name: 'Confirm and make the matches' }).click();
  await expect(card(page, 'Match 1 · Semi-final').getByText('Tigers v Eagles')).toBeVisible();

  // Changed our mind: remove it and set the teams again.
  await page.getByRole('button', { name: 'Remove 1 match' }).click();
  await page.getByRole('button', { name: 'Tap again to remove 1 match' }).click();
  for (const [i, team] of ['Eagles', 'Tigers', 'Lions'].entries()) {
    await confirm.getByLabel(`Team ${i + 1}`).selectOption({ label: team });
  }
  await confirm.getByRole('button', { name: 'Confirm and make the matches' }).click();

  const semi = card(page, 'Match 1 · Semi-final');
  await recordWithoutPlay(page, semi, null);
  await expect(semi.getByText('No winner: the organizer decides who goes through.')).toBeVisible();
  const confirmFinal = page.getByRole('form', { name: 'Confirm Final' });
  await confirmFinal.getByRole('button', { name: 'Confirm and make the match' }).click();
  await expect(confirmFinal.getByRole('alert')).toHaveText('Choose both teams.');
  await confirmFinal.getByLabel('Second team').selectOption({ label: 'Lions' });
  await confirmFinal.getByRole('button', { name: 'Confirm and make the match' }).click();

  const final = card(page, 'Match 2 · Final');
  await expect(final.getByText('Eagles v Lions')).toBeVisible();
  await recordWithoutPlay(page, final, null);
  await page.getByRole('radio', { name: 'Lions' }).click();
  await expect(page.getByRole('radio', { name: 'Lions' })).toBeChecked();
  await finish(page);
  await expect(page.getByText('Champions: Lions')).toBeVisible();
});

test('a second round that carries results over', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await newTournament(page, 'Super Four', ['Lions', 'Tigers', 'Eagles', 'Panthers']);
  await page.getByRole('radio', { name: /^Groups, second round/ }).check();
  // Two groups, then one table of four, and no knockout.
  const first = page.getByRole('listitem', { name: 'Stage 1' });
  const second = page.getByRole('listitem', { name: 'Stage 2' });
  await first.getByRole('combobox', { name: /^Groups/ }).selectOption('2');
  await second.getByLabel('Stage name').fill('Super Four');
  await second.getByRole('combobox', { name: /^Groups/ }).selectOption('1');
  await second.getByRole('checkbox', { name: /^Carry results over/ }).check();
  await page
    .getByRole('listitem', { name: 'Stage 3' })
    .getByRole('button', { name: 'Remove stage' })
    .click();
  await page.getByRole('button', { name: 'Create tournament' }).click();

  await page.getByRole('button', { name: 'Put teams in groups' }).click();
  await placeTeams(page, { 'Group A': ['Lions', 'Tigers'], 'Group B': ['Eagles', 'Panthers'] });
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await recordWithoutPlay(page, card(page, 'Match 1 · Group A'), 'Lions');
  await recordWithoutPlay(page, card(page, 'Match 2 · Group B'), 'Eagles');

  // All four go on. Lions v Tigers and Eagles v Panthers aren't played again.
  const place = page.getByRole('form', { name: 'Groups' });
  await place.getByRole('button', { name: 'Save groups' }).click();
  await expect(page.getByText('4 teams: 4 matches in 2 rounds.')).toBeVisible();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await expect(page.getByRole('region', { name: 'Super Four' }).getByText(/^Match \d/)).toHaveCount(
    4,
  );

  await page.getByRole('tab', { name: 'Tables' }).click();
  const table = page.getByRole('region', { name: /^Super Four/ });
  await expect(
    table.getByText('Results between these teams in Group stage count here too.'),
  ).toBeVisible();
  await expect(
    table
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: 'Lions' }) })
      .getByRole('cell')
      .last(),
  ).toHaveText('2');
});
