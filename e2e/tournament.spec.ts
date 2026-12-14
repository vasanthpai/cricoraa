import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

/** Taps the label: the radio itself is hidden, and can sit under the bottom navigation. */
const choose = (page: Page, name: string) =>
  page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name, exact: true }) })
    .click();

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
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick at least two teams.');
  for (const team of ['Lions', 'Tigers', 'Eagles']) {
    await page.getByRole('checkbox', { name: team }).check();
  }
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('radio', { name: /^League Everyone/ })).toBeChecked();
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

test('walkovers, the points table, a draw of lots and the public page', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  for (const team of ['Lions', 'Tigers', 'Eagles']) await makeTeam(page, team, [`${team} One`]);
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Monsoon Cup');
  const slug = await page.getByLabel('Link', { exact: true }).inputValue();
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of ['Lions', 'Tigers', 'Eagles']) {
    await page.getByRole('checkbox', { name: team }).check();
  }
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('radio', { name: /^League Everyone/ })).toBeChecked();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  await expect(page.getByRole('region', { name: /^Round/ })).toHaveCount(3);

  const fixture = (p: Page, a: string, b: string) =>
    p.getByRole('listitem').filter({ hasText: new RegExp(`${a} v ${b}|${b} v ${a}`) });
  const tableRow = (p: Page, team: string) =>
    p.getByRole('row').filter({
      has: p.getByRole('rowheader', { name: team }),
    });
  const points = async (p: Page, team: string, value: string) =>
    expect(tableRow(p, team).getByRole('cell').last()).toHaveText(value);

  // Someone with the link, not signed in, watches throughout.
  const viewerContext = await browser.newContext();
  const viewer = await viewerContext.newPage();
  await viewer.goto(`/t/${slug}`);
  await expect(viewer.getByRole('heading', { name: 'Monsoon Cup' })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Not played?' })).toHaveCount(0);
  await expect(viewer.getByRole('link', { name: 'Start match' })).toHaveCount(0);

  // Tigers don't turn up. The form asks for what it needs.
  const lionsTigers = fixture(page, 'Lions', 'Tigers');
  await lionsTigers.getByRole('button', { name: 'Not played?' }).click();
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose what happened.');
  await choose(page, 'Walkover');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose who gets the win.');
  await choose(page, 'Tigers');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(lionsTigers.getByText('Tigers won: walkover (Lions did not play)')).toBeVisible();

  // That was the wrong team: undo it and record it again.
  await lionsTigers.getByRole('button', { name: 'Undo result' }).click();
  await lionsTigers.getByRole('button', { name: 'Tap again to undo' }).click();
  await expect(lionsTigers.getByRole('link', { name: 'Start match' })).toBeVisible();
  await lionsTigers.getByRole('button', { name: 'Not played?' }).click();
  await choose(page, 'Walkover');
  await choose(page, 'Lions');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(lionsTigers.getByText('Lions won: walkover (Tigers did not play)')).toBeVisible();

  // The viewer's page catches up on its own: at once, or with the minute's backup poll when a
  // freshly started local Realtime server misses the first change (see live.spec.ts).
  await expect(
    fixture(viewer, 'Lions', 'Tigers').getByText('Lions won: walkover (Tigers did not play)'),
  ).toBeVisible({ timeout: 65_000 });

  // Rain: Eagles' matches are abandoned, so both teams get a point each time.
  for (const other of ['Lions', 'Tigers']) {
    const match = fixture(page, 'Eagles', other);
    await match.getByRole('button', { name: 'Not played?' }).click();
    await choose(page, 'Abandoned');
    await page.getByRole('button', { name: 'Save result' }).click();
    await expect(match.getByText('No result', { exact: true })).toBeVisible();
  }
  await page.getByRole('tab', { name: 'Table' }).click();
  await points(page, 'Lions', '3');
  await points(page, 'Eagles', '2');
  await points(page, 'Tigers', '1');

  // On protest the organizer awards both instead, so each team has won one match.
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  const eaglesTigers = fixture(page, 'Eagles', 'Tigers');
  const eaglesLions = fixture(page, 'Eagles', 'Lions');
  const record = async (match: typeof eaglesTigers, winner: string | null) => {
    await match.getByRole('button', { name: 'Undo result' }).click();
    await match.getByRole('button', { name: 'Tap again to undo' }).click();
    await match.getByRole('button', { name: 'Not played?' }).click();
    await choose(page, winner ? 'Awarded' : 'Abandoned');
    if (winner) await choose(page, winner);
    await page.getByRole('button', { name: 'Save result' }).click();
    await expect(match.getByRole('button', { name: 'Undo result' })).toBeVisible();
  };
  await record(eaglesTigers, 'Tigers');
  await record(eaglesLions, 'Eagles');
  await page.getByRole('tab', { name: 'Table' }).click();

  // A circle: everyone beat someone, so only a draw of lots can separate them.
  const draw = page.getByRole('region', { name: 'Draw of lots' });
  await expect(draw.getByText(/are level on everything/)).toBeVisible();
  for (const [i, team] of ['Eagles', 'Lions', 'Tigers'].entries()) {
    await draw.getByLabel(`Drawn ${i + 1}`).selectOption({ label: team });
  }
  await draw.getByRole('button', { name: 'Save the draw' }).click();
  await expect(page.getByText('Draw of lots: Eagles, then Lions, then Tigers')).toBeVisible();
  await expect(page.getByText(/Eagles are ahead by a draw of lots/)).toBeVisible();

  // Finish: the champions are named and nothing can be changed until it is reopened.
  await page.getByRole('button', { name: 'Finish tournament' }).click();
  await page.getByRole('button', { name: 'Tap again to finish' }).click();
  await expect(page.getByText('Champions: Eagles')).toBeVisible();
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await expect(page.getByRole('button', { name: 'Undo result' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen tournament' })).toBeVisible();

  await viewer.reload();
  await expect(viewer.getByText('Champions: Eagles')).toBeVisible();
  await viewer.getByRole('tab', { name: 'Table' }).click();
  await points(viewer, 'Eagles', '2');

  // A link to a tournament that doesn't exist (or is private) shows nothing about it.
  await viewer.goto('/t/no-such-cup-zzzz');
  await expect(viewer.getByRole('heading', { name: 'This tournament isn’t public' })).toBeVisible();
  await viewerContext.close();
});

test('groups: choose a structure, draw the groups, a table for each, and change it later', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  const teams = ['Lions', 'Tigers', 'Eagles', 'Panthers'];
  for (const team of teams) await makeTeam(page, team, [`${team} One`]);
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Groups Cup');
  const slug = await page.getByLabel('Link', { exact: true }).inputValue();
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of teams) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();

  // Groups and knockouts, with one team from each group in a T10 final.
  await page.getByRole('radio', { name: /^Groups and knockouts/ }).check();
  const groupStage = page.getByRole('listitem', { name: 'Stage 1' });
  const final = page.getByRole('listitem', { name: 'Stage 2' });
  await expect(groupStage.getByText('2 groups of 2, 2 matches')).toBeVisible();
  await expect(final.getByText('4 teams: semi-finals and final')).toBeVisible();
  await groupStage.getByRole('combobox', { name: /^Groups/ }).selectOption('3');
  await expect(page.getByText('3 groups need at least 6 teams. You have 4.')).toBeVisible();
  await groupStage.getByRole('combobox', { name: /^Groups/ }).selectOption('2');
  await groupStage.getByLabel('Go through from each group').selectOption('0');
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(
    groupStage.getByText('At least two teams must go through to the next stage.'),
  ).toBeVisible();
  await groupStage.getByLabel('Go through from each group').selectOption('1');
  await final.getByLabel('Stage name').fill('The Final');
  await final.getByRole('checkbox', { name: 'This stage has its own format' }).check();
  await final
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: 'T10', exact: true }) })
    .click();
  await page.getByRole('button', { name: 'Create tournament' }).click();

  // Teams must be in groups before there can be matches.
  await expect(page.getByRole('heading', { name: 'Groups Cup' })).toBeVisible();
  await expect(page.getByText('4 teams aren’t in a group yet.')).toBeVisible();
  const finalCard = page.getByRole('region', { name: 'The Final' });
  await expect(
    finalCard.getByText('2 teams from Group stage: winner of each group.'),
  ).toBeVisible();
  await expect(finalCard.getByText(/10 overs/)).toBeVisible();
  await page.getByRole('button', { name: 'Put teams in groups' }).click();
  const place = page.getByRole('form', { name: 'Groups' });
  await place.getByRole('button', { name: 'Save groups' }).click();
  await expect(place.getByRole('alert')).toHaveText(/^Choose a group for /);
  await place.getByRole('button', { name: 'Draw at random' }).click();
  await expect(place.getByText('Group A: 2 · Group B: 2')).toBeVisible();
  // By hand, for a known draw: Lions and Tigers in A.
  for (const [team, group] of [
    ['Lions', 'Group A'],
    ['Tigers', 'Group A'],
    ['Eagles', 'Group B'],
    ['Panthers', 'Group B'],
  ] as const) {
    await place.getByLabel(team).selectOption({ label: group });
  }
  await place.getByRole('button', { name: 'Save groups' }).click();
  const groupA = page.getByRole('region', { name: 'Group A' });
  await expect(groupA.getByRole('listitem')).toHaveText(['Lions', 'Tigers']);

  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await expect(page.getByText('4 teams in 2 groups: 2 matches in 1 round.')).toBeVisible();
  await page.getByRole('button', { name: 'Make fixtures' }).click();
  const groupAMatch = page.getByRole('listitem').filter({ hasText: 'Match 1 · Group A' });
  await expect(groupAMatch.getByText(/Lions v Tigers|Tigers v Lions/)).toBeVisible();
  await expect(page.getByText('Match 2 · Group B')).toBeVisible();

  // A match added by hand stays within a group.
  const add = page.getByRole('form', { name: 'Add a match' });
  await add.getByLabel('Home team').selectOption({ label: 'Eagles' });
  await expect(add.getByLabel('Away team').getByRole('option')).toHaveText([
    'Choose a team',
    'Eagles',
    'Panthers',
  ]);

  // One table per group.
  await groupAMatch.getByRole('button', { name: 'Not played?' }).click();
  await choose(page, 'Walkover');
  await choose(page, 'Lions');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(groupAMatch.getByText(/Lions won: walkover/)).toBeVisible();
  await page.getByRole('tab', { name: 'Tables' }).click();
  await expect(groupA.getByRole('rowheader')).toHaveText([/Lions/, /Tigers/]);
  await expect(page.getByRole('region', { name: 'Group B' }).getByRole('rowheader')).toHaveCount(2);

  // With a result in, the groups are fixed; names and later stages can still change.
  await page.getByRole('tab', { name: /Teams/ }).click();
  await expect(page.getByText(/so the groups can’t change/)).toBeVisible();
  await page.getByRole('link', { name: 'Change structure' }).click();
  await expect(groupStage.getByText(/its groups and rounds can’t change/)).toBeVisible();
  await groupStage.getByLabel('Name of group 1').fill('Pool North');
  await final.getByRole('button', { name: 'Remove stage' }).click();
  await page.getByRole('button', { name: 'Save structure' }).click();
  await expect(page.getByText('Match 1 · Pool North')).toBeVisible();
  await expect(page.getByRole('region', { name: 'The Final' })).toHaveCount(0);

  // The public page shows the groups and tables, without the controls.
  await page.goto(`/t/${slug}`);
  await expect(page.getByText('Match 1 · Pool North')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Change structure' })).toHaveCount(0);
  await page.getByRole('tab', { name: /Teams/ }).click();
  await expect(page.getByRole('region', { name: 'Pool North' }).getByText('Lions')).toBeVisible();
});
