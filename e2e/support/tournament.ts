import { expect, type Locator, type Page } from '@playwright/test';

/** Taps the label: the radio itself is hidden, and can sit under the bottom navigation. */
export const choose = (page: Page, name: string) =>
  page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name, exact: true }) })
    .click();

/** A team with its squad, made on the Teams page. */
export async function makeTeam(page: Page, name: string, players: string[]) {
  await page.goto('/teams');
  const newTeam = page.getByRole('form', { name: 'New team' });
  await newTeam.getByLabel('Team name').fill(name);
  await newTeam.getByRole('button', { name: 'Add team' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(name) })).toBeVisible();
  const addPlayer = page.getByRole('form', { name: 'Add player' });
  for (const player of players) {
    // The field clears once the last player is saved; typing earlier would be wiped.
    await expect(addPlayer.getByLabel('Player name')).toHaveValue('');
    await addPlayer.getByLabel('Player name').fill(player);
    await addPlayer.getByRole('button', { name: 'Add player' }).click();
    await expect(page.getByRole('region', { name: 'Squad' }).getByText(player)).toBeVisible();
  }
}

/** Makes a T5 tournament up to its last step, where the structure is chosen. */
export async function newTournament(page: Page, name: string, teams: string[]): Promise<string> {
  for (const team of teams) await makeTeam(page, team, [`${team} One`]);
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill(name);
  const slug = await page.getByLabel('Link', { exact: true }).inputValue();
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of teams) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  return slug;
}

/** Puts each team in a group by hand, for a known draw, on the Teams tab. */
export async function placeTeams(page: Page, groups: Record<string, string[]>) {
  const form = page.getByRole('form', { name: 'Groups' });
  for (const [group, teams] of Object.entries(groups)) {
    for (const team of teams) await form.getByLabel(team).selectOption({ label: group });
  }
  await form.getByRole('button', { name: 'Save groups' }).click();
  await expect(form).toHaveCount(0);
}

/** Records how a match ended without play; no winner means it was abandoned. */
export async function recordWithoutPlay(page: Page, match: Locator, winner: string | null) {
  await match.getByRole('button', { name: 'Not played?' }).click();
  await choose(page, winner ? 'Walkover' : 'Abandoned');
  if (winner) await choose(page, winner);
  await page.getByRole('button', { name: 'Save result' }).click();
  // The card itself can move: a stage folds away once its last match is over.
  await expect(page.getByRole('form', { name: /^Result of match/ })).toHaveCount(0);
}

/**
 * Shows the points tables: their own tab on a phone; on a computer they sit beside the
 * fixtures (ADR 0020), so the Fixtures tab shows them.
 */
export async function showTables(page: Page) {
  const tab = page.getByRole('tab', { name: /^Tables?$/ });
  if (await tab.isVisible()) await tab.click();
  else await page.getByRole('tab', { name: 'Fixtures' }).click();
}
