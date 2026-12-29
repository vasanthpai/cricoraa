import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const SQUADS: Record<string, [string, string]> = {
  Lions: ['Lalit', 'Lokesh'],
  Tigers: ['Tarun', 'Tejas'],
  Eagles: ['Esha', 'Eknath'],
};
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('stats, awards and the tournament summary', async ({ page, request, browser }) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('stats'));
  for (const [team, players] of Object.entries(SQUADS)) await makeTeam(page, team, players);

  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Stats Cup');
  const slug = await page.getByLabel('Link', { exact: true }).inputValue();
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
  const tournamentUrl = page.url();

  // Before a ball: no leaderboards, and nothing to suggest.
  await page.getByRole('tab', { name: 'Stats' }).click();
  await expect(page.getByText('Leaderboards appear once the first ball is bowled.')).toBeVisible();

  // Play the first fixture: 8 runs, declared; then the chase hits 6 and 4.
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  const card = page.getByRole('region', { name: 'Round 1' }).getByRole('listitem').first();
  const [first, second] = ((await card.getByText(/ v /).first().textContent()) ?? '').split(
    ' v ',
  ) as [string, string];
  await card.getByRole('link', { name: 'Start match' }).click();
  for (const team of [first, second]) {
    await expect(page.getByRole('heading', { name: `${team} XI` })).toBeVisible();
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(1).check();
    await page.getByLabel('Captain').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await choose(page, first);
  await choose(page, 'Bat');
  await page.getByRole('button', { name: 'Start match' }).click();
  await page.getByRole('link', { name: 'Start scoring' }).click();

  const open = async (batting: string, bowling: string) => {
    const [striker, nonStriker] = SQUADS[batting]!;
    await region(page, 'Striker').getByRole('button', { name: striker }).click();
    await region(page, 'Non-striker').getByRole('button', { name: nonStriker }).click();
    await region(page, 'Opening bowler').getByRole('button', { name: SQUADS[bowling]![0] }).click();
    await tap(page, 'Start innings');
  };
  await open(first, second);
  await tap(page, 'Four, 4 runs');
  await tap(page, 'Four, 4 runs');
  await tap(page, 'Rain or end the match');
  await region(page, 'Rain or end the match')
    .getByRole('button', { name: /declare/ })
    .click();
  await region(page, 'Rain or end the match').getByRole('button', { name: 'Confirm' }).click();
  await open(second, first);
  await tap(page, 'Six, 6 runs');
  await tap(page, 'Four, 4 runs');
  await expect(page.getByText(`${second} won by 1 wicket`).first()).toBeVisible();
  await expect(page.getByText('✓ Synced')).toBeVisible();

  // The chase's striker tops the runs, with their figures a tap away.
  const [chaser] = SQUADS[second]!;
  const [opener] = SQUADS[first]!;
  await page.goto(tournamentUrl);
  await page.getByRole('tab', { name: 'Stats' }).click();
  const runs = region(page, 'Most runs');
  const rows = runs.locator('summary');
  await expect(rows.nth(0)).toHaveText(`1${chaser} ${second}10`);
  await expect(rows.nth(1)).toHaveText(`2${opener} ${first}8`);
  await runs.getByText(chaser).click();
  await expect(runs).toContainText('Batting: 10 runs in 1 innings · best 10*');
  await expect(region(page, 'Records')).toContainText(`${second} by 1 wicket with 28 balls left`);

  // The organizer confirms the suggested best batter and adds an award of their own.
  const awards = region(page, 'Awards');
  const bestBatter = awards.getByRole('listitem').filter({ hasText: 'Best batter' });
  await expect(bestBatter).toContainText(`Suggested: ${chaser} (${second}) · 10 runs`);
  await bestBatter.getByRole('button', { name: `Confirm ${chaser}` }).click();
  await expect(bestBatter.getByText(`${chaser} (${second})`, { exact: true })).toBeVisible();
  const add = page.getByRole('form', { name: 'Add an award' });
  await add.getByLabel('Award of your own').fill('Fair play');
  await add.getByLabel('Winner').selectOption({ label: `${opener} (${first})` });
  await add.getByRole('button', { name: '+ Add award' }).click();
  await expect(awards.getByRole('listitem').filter({ hasText: 'Fair play' })).toContainText(
    `${opener} (${first})`,
  );

  // Anyone with the link sees the confirmed awards and the summary, and can share the card.
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(`/t/${slug}/summary`);
  await expect(viewer.getByRole('heading', { name: 'Stats Cup: summary' })).toBeVisible();
  const shown = region(viewer, 'Awards');
  await expect(shown.getByRole('listitem')).toHaveCount(2);
  await expect(shown).toContainText(`Best batter${chaser} (${second})`);
  await expect(shown).not.toContainText('Suggested');
  await expect(region(viewer, 'Most runs').locator('summary').first()).toContainText(chaser);
  await viewer.getByRole('button', { name: 'Share summary card' }).click();
  await expect(
    viewer.getByRole('dialog', { name: 'Tournament summary card' }).getByRole('img'),
  ).toBeVisible();
});
