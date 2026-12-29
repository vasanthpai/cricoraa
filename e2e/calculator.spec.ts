import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam, recordWithoutPlay } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const SQUADS: Record<string, [string, string]> = {
  Lions: ['Lalit', 'Lokesh'],
  Tigers: ['Tarun', 'Tejas'],
  Eagles: ['Esha', 'Eknath'],
};
const fixture = (page: Page, a: string, b: string) =>
  page.getByRole('listitem').filter({ hasText: new RegExp(`${a} v ${b}|${b} v ${a}`) });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('what a team needs: before the match and at the innings break', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('calculator'));
  for (const [team, players] of Object.entries(SQUADS)) await makeTeam(page, team, players);

  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Calculator Cup');
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('2');
  await page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }).uncheck();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of Object.keys(SQUADS)) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await expect(page.getByRole('region', { name: /^Round/ })).toHaveCount(3);

  // Lions get a walkover against Tigers: 2 points, and no net run rate yet.
  await recordWithoutPlay(page, fixture(page, 'Lions', 'Tigers'), 'Lions');

  // Before Tigers v Eagles: a win puts Tigers top, unless Lions also beat Eagles.
  const card = fixture(page, 'Tigers', 'Eagles');
  await card.getByText('What they need').click();
  await expect(card.getByLabel('First-innings score to assume')).toHaveValue('38');
  await card.getByLabel('Tigers want to').selectOption({ label: 'finish top' });
  const tigers = card.getByRole('region', { name: 'What Tigers need' });
  await expect(tigers).toContainText('Batting first, scoring 38: any win is enough.');
  await expect(tigers).toContainText('Chasing, if Eagles score 38: any win is enough (reach 39).');
  await card.getByLabel(/^(Lions v Eagles|Eagles v Lions)/).selectOption({ label: 'Lions win' });
  await expect(tigers).toContainText(
    'Batting first, scoring 38: not possible, even with the biggest win.',
  );
  await expect(tigers).toContainText(
    'Chasing, if Eagles score 38: not possible, even with the fastest chase.',
  );

  // Play Tigers v Eagles: Eagles bat and declare on 8, so a Tigers win in the chase is enough
  // to go top on net run rate. (Chasing instead, Eagles would need 9 in two balls.)
  const title = (await card.getByText(/ v /).first().textContent()) ?? '';
  const [home, away] = title.split(' v ') as [string, string];
  await card.getByRole('link', { name: 'Start match' }).click();
  for (const team of [home, away]) {
    await expect(page.getByRole('heading', { name: `${team} XI` })).toBeVisible();
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(1).check();
    await page.getByLabel('Captain').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await choose(page, 'Eagles');
  await choose(page, 'Bat');
  await page.getByRole('button', { name: 'Start match' }).click();
  await page.getByRole('link', { name: 'Start scoring' }).click();

  const open = async (batting: string, bowling: string) => {
    const [striker, nonStriker] = SQUADS[batting]!;
    await region(page, 'Striker').getByRole('button', { name: striker }).click();
    await region(page, 'Non-striker').getByRole('button', { name: nonStriker }).click();
    await region(page, 'Opening bowler').getByRole('button', { name: SQUADS[bowling]![0] }).click();
    await page.getByRole('button', { name: 'Start innings', exact: true }).click();
  };
  await open('Eagles', 'Tigers');
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await page.getByRole('button', { name: 'Rain or end the match' }).click();
  const sheet = region(page, 'Rain or end the match');
  await sheet.getByRole('button', { name: /declare/ }).click();
  await sheet.getByRole('button', { name: 'Confirm' }).click();

  // At the break the scorer sees what the chase is worth in the table.
  const chaseLine = /A win is enough for Tigers to finish (top|above \w+)\./;
  await expect(page.getByRole('status').filter({ hasText: chaseLine })).toBeVisible();
  await expect(page.getByText('✓ Synced')).toBeVisible();

  // So does anyone on the live page; it goes once the chase is under way… and stays.
  const matchId = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/m/${matchId}`);
  await expect(page.getByRole('status').filter({ hasText: chaseLine })).toBeVisible();
  // The tag above the teams opens the public tournament page.
  await page.getByRole('link', { name: 'Calculator Cup ›' }).click();
  await expect(page).toHaveURL(/\/t\//);
});
