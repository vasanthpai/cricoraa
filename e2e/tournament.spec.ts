import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const choose = (page: Page, name: string) =>
  page.getByRole('radio', { name, exact: true }).check({ force: true });

/** A team with its squad, made on the Teams page. */
async function makeTeam(page: Page, name: string, players: string[]) {
  await page.goto('/teams');
  const newTeam = page.getByRole('form', { name: 'New team' });
  await newTeam.getByLabel('Team name').fill(name);
  await newTeam.getByRole('button', { name: 'Add team' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(name) })).toBeVisible();
  const addPlayer = page.getByRole('form', { name: 'Add player' });
  for (const player of players) {
    await addPlayer.getByLabel('Player name').fill(player);
    await addPlayer.getByRole('button', { name: 'Add player' }).click();
    await expect(page.getByRole('region', { name: 'Squad' }).getByText(player)).toBeVisible();
  }
}

test('create a tournament, make fixtures, trim a squad and start a match', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await makeTeam(page, 'Lions', ['Lalit', 'Lokesh', 'Liyakat']);
  await makeTeam(page, 'Tigers', ['Tarun', 'Tejas', 'Tanmay']);
  await makeTeam(page, 'Eagles', ['Esha', 'Eknath', 'Elango']);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Tournaments' })
    .click();
  await expect(page.getByText('No tournaments yet')).toBeVisible();
  await page.getByRole('link', { name: 'New tournament' }).click();

  // Details: the link follows the name.
  await page.getByLabel('Tournament name').fill('Sunday League');
  await expect(page.getByLabel('Link', { exact: true })).toHaveValue(/^sunday-league-[a-z2-9]{4}$/);
  await page.getByLabel('Ground (optional)').fill('Maidan');
  await page.getByRole('button', { name: 'Next' }).click();

  // Format: T5, 2 a side, no bowling limit.
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('2');
  await page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }).uncheck();
  await page.getByRole('button', { name: 'Next' }).click();

  // Points: standard, once each.
  await expect(page.getByRole('radio', { name: /^Standard/ })).toBeChecked();
  await page.getByRole('button', { name: 'Next' }).click();

  // Teams: at least two.
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick at least two teams.');
  for (const team of ['Lions', 'Tigers', 'Eagles']) {
    await page.getByRole('checkbox', { name: team }).check();
  }
  await page.getByRole('button', { name: 'Create tournament' }).click();

  await expect(page.getByRole('heading', { name: 'Sunday League' })).toBeVisible();
  await expect(page.getByText('3 teams: 3 matches in 3 rounds.')).toBeVisible();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await expect(page.getByRole('region', { name: /^Round/ })).toHaveCount(3);
  await expect(page.getByText('Under way')).toBeVisible();

  // Remove a fixture (with a confirm step), then add it back by hand.
  const round3 = page.getByRole('region', { name: 'Round 3' });
  const removed = (await round3.getByText(/ v /).textContent()) ?? '';
  await round3.getByRole('button', { name: 'Remove' }).click();
  await round3.getByRole('button', { name: 'Tap again to remove' }).click();
  await expect(page.getByRole('region', { name: 'Round 3' })).toHaveCount(0);
  const [home, away] = removed.split(' v ');
  const add = page.getByRole('form', { name: 'Add a match' });
  await add.getByLabel('Home team').selectOption({ label: home! });
  await add.getByLabel('Away team').selectOption({ label: away! });
  await add.getByLabel('Round').fill('3');
  await add.getByRole('button', { name: '+ Add match' }).click();
  await expect(page.getByRole('region', { name: 'Round 3' }).getByText(removed)).toBeVisible();

  // Trim Lions' tournament squad: Liyakat doesn't play.
  await page.getByRole('tab', { name: /Teams/ }).click();
  const lions = page.getByRole('listitem').filter({ hasText: 'Lions' });
  await expect(lions.getByText('3 players')).toBeVisible();
  await lions.getByRole('button', { name: 'Edit squad' }).click();
  await lions.getByRole('checkbox', { name: 'Liyakat' }).uncheck();
  await expect(lions.getByText('2 players')).toBeVisible();

  // Start the Lions match: XIs come from the tournament squads.
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  const lionsMatch = page
    .getByRole('listitem')
    .filter({ hasText: /Lions v|v Lions/ })
    .first();
  const title = (await lionsMatch.getByText(/ v /).textContent()) ?? '';
  await lionsMatch.getByRole('link', { name: 'Start match' }).click();

  const [first, second] = title.split(' v ') as [string, string];
  for (const team of [first, second]) {
    await expect(page.getByRole('heading', { name: `${team} XI` })).toBeVisible();
    if (team === 'Lions') {
      await expect(page.getByRole('checkbox', { name: 'Liyakat' })).toHaveCount(0);
    }
    const boxes = page.getByRole('checkbox');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.getByLabel('Captain').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await choose(page, first);
  await choose(page, 'Bat');
  await page.getByRole('button', { name: 'Start match' }).click();

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(`${first} bat first.`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start scoring' })).toBeVisible();

  // Back on the tournament, the match is started and can't be removed.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Tournaments' })
    .click();
  await page.getByRole('link', { name: /Sunday League/ }).click();
  await expect(page.getByRole('heading', { name: 'Sunday League' })).toBeVisible();
  const started = page.getByRole('listitem').filter({ hasText: title });
  await expect(started.getByText('Toss done')).toBeVisible();
  await expect(started.getByRole('button', { name: 'Remove' })).toHaveCount(0);
});
