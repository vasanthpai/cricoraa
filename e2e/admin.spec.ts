import { expect, test } from '@playwright/test';
import { psql } from './support/db';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase');

/** Admins are added by hand in the database, never by the app; locally that is psql. */
function makeAdmin(email: string) {
  if (!/^[a-z-]+@example\.com$/.test(email)) throw new Error(`Unexpected test email ${email}`);
  psql(
    `insert into public.platform_admins (user_id) select id from auth.users where email = '${email}'`,
  );
}

test('only an admin finds and opens the admin panel', async ({ page, request }) => {
  const email = uniqueEmail('admin');
  await signInWithCode(page, request, email);

  // An ordinary user sees no way in, and the address shows them nothing.
  await page.goto('/account');
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole('link', { name: /Admin/ })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByText('only for the people who run Cricoraa')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Figures' })).toHaveCount(0);

  makeAdmin(email);
  await page.goto('/account');
  await page.getByRole('link', { name: 'Admin panel' }).click();
  await expect(page.getByRole('region', { name: 'Figures' })).toContainText('Matches started');
  // This account was made just now.
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByText(/yesterday by this time/).first()).toBeVisible();
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('row')).toHaveCount(31);
  const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(desktop ? 1 : 0);
});

test('an admin finds a stuck match, rebuilds its score and frees the scoring phone', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const email = uniqueEmail('support');
  await signInWithCode(page, request, email);
  await setUpMatch(page);
  await page.waitForURL(/[0-9a-f-]{36}/);
  const matchId = /[0-9a-f-]{36}/.exec(page.url())![0];
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const pick = (group: string, name: string) =>
    page.getByRole('region', { name: group, exact: true }).getByRole('button', { name }).click();
  await pick('Striker', 'Lalit');
  await pick('Non-striker', 'Lokesh');
  await pick('Opening bowler', 'Tarun');
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // Another phone of the same scorer tries to send a ball, and is refused.
  const refused = await page.evaluate(
    async ({ url, key, id }) => {
      const session = JSON.parse(localStorage.getItem('cricoraa.auth')!) as {
        access_token: string;
      };
      const response = await fetch(`${url}/functions/v1/submit-events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: key },
        body: JSON.stringify({
          matchId: id,
          deviceId: crypto.randomUUID(),
          events: [{ clientId: crypto.randomUUID(), seq: 2, event: { type: 'undo' } }],
        }),
      });
      return response.status;
    },
    {
      url: process.env.VITE_SUPABASE_URL!,
      key: process.env.VITE_SUPABASE_ANON_KEY!,
      id: matchId,
    },
  );
  expect(refused).toBe(403);
  // And the stored score goes wrong.
  psql(
    `update public.match_snapshots set state = jsonb_set(state, '{innings,0,runs}', '999') where match_id = '${matchId}'`,
  );

  makeAdmin(email);
  await page.goto('/admin/health');
  const checks = page.getByRole('list', { name: 'Checks' });
  await expect(checks.getByRole('heading')).toHaveText([
    'Asked for help',
    'Refused balls',
    'Scores behind',
    'Quiet live matches',
    'Database size',
    'New errors',
  ]);
  await expect(checks).toContainText('Another phone is the scoring phone');

  await page
    .getByRole('navigation', { name: 'Admin' })
    .getByRole('link', { name: 'Matches', exact: true })
    .click();
  // Every match is listed; the start of its ID finds this one.
  const search = page.getByLabel('Team, tournament, or match link or ID');
  await search.fill(matchId.slice(0, 13));
  await page.getByRole('button', { name: 'Find' }).click();
  const list = page.getByRole('region', { name: 'Every match' });
  await expect(list.getByRole('row')).toHaveCount(2);
  await expect(list.getByRole('row').nth(1)).toContainText('Live');
  await list.getByRole('link', { name: 'Lions v Tigers' }).click();
  const match = page.getByRole('region', { name: 'Match' });
  await expect(match.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  // Back to the list, and a pasted link opens its match straight away.
  await page.getByRole('link', { name: '← All matches' }).click();
  await expect(list.getByRole('row')).toHaveCount(2);
  await search.fill(`https://cricoraa.example/m/${matchId}`);
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(match.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  await expect(match).toContainText('Another phone is the scoring phone (entry 3, once)');

  await match.getByRole('button', { name: 'Check the score' }).click();
  await expect(match.getByText('The score is wrong')).toBeVisible();
  await match.getByRole('button', { name: 'Rebuild the score' }).click();
  await expect(match.getByText('Rebuilt. The score agrees with every ball.')).toBeVisible();

  await match.getByRole('button', { name: 'Free the scoring phone' }).click();
  await match.getByRole('button', { name: 'Yes, free it' }).click();
  await expect(match.getByRole('heading', { name: 'Scoring phone' })).toHaveCount(0);
  await expect(
    match.getByRole('list', { name: 'What admins did' }).getByRole('listitem'),
  ).toHaveText([/Scoring phone freed by you/, /Score rebuilt by you/]);

  // A private match keeps its teams to itself.
  psql(`update public.matches set visibility = 'private' where id = '${matchId}'`);
  await page.reload();
  await expect(match.getByRole('heading', { name: 'Private match' })).toBeVisible();
  await expect(match).not.toContainText('Lions');
});

test('support fixes a ball when the organizer asks, and everyone sees it', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('asks'));
  await setUpMatch(page);
  const matchPath = new URL(page.url()).pathname;
  const matchId = matchPath.split('/').at(-1)!;
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const pick = (group: string, name: string) =>
    page.getByRole('region', { name: group, exact: true }).getByRole('button', { name }).click();
  await pick('Striker', 'Lalit');
  await pick('Non-striker', 'Lokesh');
  await pick('Opening bowler', 'Tarun');
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(`/m/${matchId}`);
  await expect(viewer.getByText('Lions 4/0').first()).toBeVisible();

  // Nobody asked yet: the admin can look at the technical details, not change anything.
  const admin = await (await browser.newContext()).newPage();
  const email = uniqueEmail('helper');
  await signInWithCode(admin, request, email);
  makeAdmin(email);
  await admin.goto(`/admin/matches?match=${matchId}`);
  await expect(admin.getByText('Nobody asked for help, so it can’t be changed.')).toBeVisible();

  await page.getByRole('link', { name: '← Match' }).click();
  await page.getByRole('button', { name: 'Get help' }).click();
  await page.getByLabel('What went wrong?').fill('The first ball was a six, not a four');
  await page.getByRole('button', { name: 'Ask for help' }).click();
  await expect(page.getByText('You asked Cricoraa support for help')).toBeVisible();

  // The admin finds the request, says why, and changes the ball as the scorer would.
  await admin.goto('/admin/health');
  await expect(admin.getByRole('list', { name: 'Checks' })).toContainText('waiting for help');
  await admin.goto(`/admin/matches?match=${matchId}`);
  const support = admin.getByRole('region', { name: 'Fix this match' });
  await expect(support).toContainText('The first ball was a six, not a four');
  await support.getByLabel('Reason for the fix').fill('Both captains agreed it was a six');
  await support.getByRole('button', { name: 'Start fixing' }).click();
  await support.getByRole('link', { name: 'Open the match' }).click();
  await expect(admin.getByText('You’re here as Cricoraa support')).toBeVisible();
  await admin.getByRole('link', { name: 'Open scoring to fix it' }).click();
  await admin.getByRole('button', { name: 'Other phone off or lost? Take over scoring' }).click();
  await admin.getByRole('button', { name: 'Take over', exact: true }).click();
  await expect(admin.getByText('Lions 4/0')).toBeVisible();
  await admin.getByRole('button', { name: 'Scorecard', exact: true }).click();
  await admin.getByRole('tab', { name: 'Overs' }).click();
  await admin.getByRole('button', { name: 'Edit over 1 delivery 1: 4' }).click();
  await admin.getByRole('button', { name: 'Six' }).click();
  await admin.getByRole('button', { name: 'Save change' }).click();
  await expect(admin.getByText('Ball 0.1 changed')).toBeVisible();
  await admin.getByRole('button', { name: 'Back to scoring' }).click();
  await expect(admin.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // Meanwhile the scorer's phone waits.
  await page.getByRole('link', { name: 'Continue scoring' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cricoraa support is correcting this match' }),
  ).toBeVisible();

  await admin.goto(`/admin/matches?match=${matchId}`);
  await support.getByRole('button', { name: 'Finish and give it back' }).click();
  await expect(admin.getByText('Nobody asked for help, so it can’t be changed.')).toBeVisible();
  await admin.goto(matchPath);
  await expect(admin.getByRole('button', { name: 'Swap a player' })).toHaveCount(0);

  // The scorer carries on from the corrected score.
  await page.reload();
  await expect(page.getByText('Lions 6/0')).toBeVisible();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(page.getByText('Lions 10/0')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // The viewer, who never reloaded, sees the score and why it changed.
  await expect(viewer.getByText('Lions 10/0').first()).toBeVisible();
  await viewer.getByRole('tab', { name: 'Changes' }).click();
  await expect(
    viewer.getByText('Corrected by Cricoraa support: Both captains agreed it was a six'),
  ).toBeVisible();
});

test('support gives a wrong name’s balls to the right player, and the scorer goes on', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('wrong-name'));
  await setUpMatch(page, { bench: ['Laxman', 'Tilak'] });
  const matchPath = new URL(page.url()).pathname;
  const matchId = matchPath.split('/').at(-1)!;
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const pick = (group: string, name: string) =>
    page.getByRole('region', { name: group, exact: true }).getByRole('button', { name }).click();
  await pick('Striker', 'Lalit');
  await pick('Non-striker', 'Lokesh');
  await pick('Opening bowler', 'Tarun');
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await page.getByRole('button', { name: 'Six, 6 runs', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(`/m/${matchId}`);
  await expect(viewer.getByText('Lions 10/0').first()).toBeVisible();

  // Lalit has batted, so the organizer can't swap him and is sent to support.
  await page.getByRole('link', { name: '← Match' }).click();
  await page.getByRole('button', { name: 'Swap a player' }).click();
  await expect(page.getByRole('option', { name: 'Lalit (has played)' })).toBeDisabled();
  await page.getByRole('button', { name: 'Get help' }).click();
  await page.getByLabel('What went wrong?').fill('It was Laxman batting, not Lalit');
  await page.getByRole('button', { name: 'Ask for help' }).click();
  await expect(page.getByText('You asked Cricoraa support for help')).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  const email = uniqueEmail('mover');
  await signInWithCode(admin, request, email);
  makeAdmin(email);
  await admin.goto(`/admin/matches?match=${matchId}`);
  const support = admin.getByRole('region', { name: 'Fix this match' });
  await support.getByLabel('Reason for the fix').fill('Laxman opened, not Lalit');
  await support.getByRole('button', { name: 'Start fixing' }).click();
  await support.getByRole('link', { name: 'Open the match' }).click();
  const move = async () => {
    await admin.getByRole('button', { name: 'Swap a player' }).click();
    await admin.getByLabel('Player out').selectOption({ label: 'Lalit (has played)' });
    await admin.getByLabel('Player in').selectOption({ label: 'Laxman' });
    await expect(admin.getByText('becomes Laxman’s. The score doesn’t change.')).toBeVisible();
    await admin.getByRole('button', { name: 'Move everything to the new player' }).click();
  };

  // The scorer's phone still has the match, and may hold balls nobody else knows about.
  await move();
  await expect(admin.getByText('Another phone is scoring this match')).toBeVisible();
  await admin.getByRole('link', { name: 'Open scoring to fix it' }).click();
  await admin.getByRole('button', { name: 'Other phone off or lost? Take over scoring' }).click();
  await admin.getByRole('button', { name: 'Take over', exact: true }).click();
  await expect(admin.getByText('Lions 10/0')).toBeVisible();
  await admin.getByRole('link', { name: '← Match' }).click();
  await move();
  await expect(
    admin.getByText('Laxman is in the XI instead of Lalit, with everything scored'),
  ).toBeVisible();

  // The viewer, who never reloaded, sees the right name with the same score, and why.
  await viewer.getByRole('tab', { name: 'Scorecard' }).click();
  await expect(viewer.getByRole('row', { name: /Laxman.* 10\* / })).toBeVisible();
  await expect(viewer.getByText('Lalit')).toHaveCount(0);
  await viewer.getByRole('tab', { name: 'Changes' }).click();
  await expect(
    viewer.getByText('Laxman replaced Lalit in the Lions XI, with everything scored'),
  ).toBeVisible();

  // The scorer goes on, and Undo still takes back the last ball, not the name.
  await admin.goto(`/admin/matches?match=${matchId}`);
  await support.getByRole('button', { name: 'Finish and give it back' }).click();
  await expect(admin.getByText('Nobody asked for help, so it can’t be changed.')).toBeVisible();
  await page.goto(`${matchPath}/score`);
  await expect(page.getByText('Lions 10/0')).toBeVisible();
  await page.getByRole('button', { name: 'Undo 6 by Laxman' }).click();
  await expect(page.getByText('Lions 4/0')).toBeVisible();
  await expect(page.getByText('Laxman').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();
  await expect(viewer.getByText('Lions 4/0').first()).toBeVisible();
});

test('an admin hides a public match and a tournament, and shows them again', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  const organizer = uniqueEmail('hidden');
  await signInWithCode(page, request, organizer);
  await setUpMatch(page);
  const matchPath = new URL(page.url()).pathname;
  const matchId = matchPath.split('/').at(-1)!;
  const slug = `hide-me-${matchId.slice(0, 8)}`;
  psql(
    `insert into public.tournaments (name, slug, owner_id, playing_conditions, rules, visibility)
     select 'Hide Me Cup', '${slug}', m.created_by, m.playing_conditions,
            '{"schemaVersion":1,"name":"Standard"}', 'public'
       from public.matches m where m.id = '${matchId}'`,
  );
  const viewer = await (await browser.newContext()).newPage();
  const gone = viewer.getByRole('heading', { name: 'This page isn’t available' });
  await viewer.goto(`/m/${matchId}`);
  await expect(viewer.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  if (process.env.VITE_CONTACT_EMAIL) {
    await expect(viewer.getByRole('link', { name: 'Report this page' })).toHaveAttribute(
      'href',
      new RegExp(`^mailto:.*${matchId}`),
    );
  }

  const admin = await (await browser.newContext()).newPage();
  const email = uniqueEmail('moderator');
  await signInWithCode(admin, request, email);
  makeAdmin(email);
  const find = async (link: string) => {
    await admin.goto('/admin/pages');
    await admin.getByLabel('Link to a match or tournament').fill(link);
    await admin.getByRole('button', { name: 'Find' }).click();
  };
  await find(`Please look: https://cricoraa.example/m/${matchId}`);
  const found = admin.getByRole('region', { name: 'Page', exact: true });
  await expect(found.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();
  await found.getByRole('button', { name: 'Hide this match' }).click();
  await expect(found.getByText('Give a reason.')).toBeVisible();
  await found.getByLabel('Reason for hiding it').fill('The ground name is a home address');
  await found.getByRole('button', { name: 'Hide this match' }).click();
  await expect(found.getByRole('button', { name: 'Show it again' })).toBeVisible();

  await viewer.reload();
  await expect(gone).toBeVisible();
  // The organizer still has the match, and reads why.
  await page.reload();
  const notice = page.getByRole('region', { name: 'Hidden by Cricoraa' });
  await expect(notice).toContainText('The ground name is a home address');
  await expect(page.getByRole('link', { name: 'Start scoring' })).toBeVisible();

  await admin
    .getByRole('region', { name: 'Hidden now' })
    .getByRole('button', { name: /Lions v Tigers.*home address/ })
    .first()
    .click();
  await found.getByRole('button', { name: 'Show it again' }).click();
  await expect(found.getByRole('button', { name: 'Hide this match' })).toBeVisible();
  await viewer.reload();
  await expect(viewer.getByRole('heading', { name: 'Lions v Tigers' })).toBeVisible();

  await find(`/t/${slug}`);
  await found.getByLabel('Reason for hiding it').fill('It uses a real club’s name');
  await found.getByRole('button', { name: 'Hide this tournament and its matches' }).click();
  await expect(found.getByRole('button', { name: 'Show it again' })).toBeVisible();
  await viewer.goto(`/t/${slug}`);
  await expect(gone).toBeVisible();
  await page.goto(`/t/${slug}`);
  await expect(notice).toContainText('Its matches are hidden too');
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);

  // The Tournaments tab lists it as hidden, and leads back to showing it.
  await admin
    .getByRole('navigation', { name: 'Admin' })
    .getByRole('link', { name: 'Tournaments' })
    .click();
  await admin.getByLabel('Name, link, ground, organizer or ID').fill(slug);
  await admin.getByRole('button', { name: 'Find' }).click();
  const tournaments = admin.getByRole('region', { name: 'Every tournament' });
  await expect(tournaments.getByRole('row')).toHaveCount(2);
  await expect(tournaments.getByRole('row').nth(1)).toContainText('Hidden');
  await expect(tournaments.getByRole('link', { name: 'Hide Me Cup' })).toHaveAttribute(
    'href',
    `/t/${slug}`,
  );
  await tournaments.getByRole('link', { name: 'Show it again' }).click();
  await expect(found.getByRole('button', { name: 'Show it again' })).toBeVisible();

  // A private tournament is found by its ID only, and shows no name.
  psql(`update public.tournaments set visibility = 'private' where slug = '${slug}'`);
  await admin.goto(`/admin/tournaments?q=${slug}`);
  await expect(tournaments).toHaveCount(0);
  await expect(admin.getByText('No tournaments fit these filters.')).toBeVisible();
});

test('an admin copies a post about public matches, with names only on purpose', async ({
  page,
  request,
}) => {
  const email = uniqueEmail('promoter');
  await signInWithCode(page, request, email);
  await setUpMatch(page);
  await page.waitForURL(/[0-9a-f-]{36}/);
  const matchId = /[0-9a-f-]{36}/.exec(page.url())![0];
  // A finished match, as the server stores it.
  psql(
    `insert into public.match_events (match_id, seq, client_id, type, payload, created_by)
     select id, 0, gen_random_uuid(), 'inningsStart', '{}', created_by
       from public.matches where id = '${matchId}';
     insert into public.match_snapshots (match_id, last_seq, result, state)
     select '${matchId}', 0, '{"kind":"win"}', jsonb_build_object('innings', jsonb_build_array(
       jsonb_build_object('battingSide', 'home', 'runs', 60, 'wickets', 1, 'legalBalls', 30,
         'superOver', null, 'bowlers', '{}'::jsonb, 'batters', jsonb_build_object(p.id,
           jsonb_build_object('runs', 50, 'balls', 20, 'sixes', 3, 'status', 'notOut')))))
       from public.match_players mp join public.players p on p.id = mp.player_id
      where mp.match_id = '${matchId}' and p.name = 'Lalit'`,
  );
  makeAdmin(email);
  await page.goto('/admin/promotion');
  const highlights = page.getByRole('region', { name: 'Highlights' });
  await expect(highlights.getByText('Highest total')).toBeVisible();
  const post = page.getByRole('region', { name: 'Post' });
  await expect(post).toContainText('Cricket on Cricoraa in');
  await expect(post).toContainText('Highest score:');
  // Other tests finish matches too, so only the shape of the names is certain.
  await expect(post.getByText(/Highest score: .*\(.+ against .+\)/)).toHaveCount(0);
  await post.getByRole('checkbox', { name: /Add names/ }).check();
  await expect(post.getByText(/Highest score: .*\(.+ against .+\)/)).toBeVisible();
  await page.getByRole('button', { name: 'All time' }).click();
  await expect(post).toContainText('Cricket on Cricoraa so far');

  // No token on a test server: the check says so instead of saying that all is fine.
  await page.goto('/admin/health');
  await expect(page.getByRole('list', { name: 'Checks' })).toContainText(
    'Sentry isn’t connected here',
  );
});

test('an admin chooses the home page for everyone in Site', async ({ page, request }, testInfo) => {
  // The setting is shared by every test: change it from one project only, and put it back.
  test.skip(testInfo.project.name !== 'desktop-chrome', 'changes a setting shared by every test');
  const email = uniqueEmail('site');
  await signInWithCode(page, request, email);
  makeAdmin(email);
  await page.goto('/admin/site');

  const organizer = page.getByRole('radio', { name: 'Run the whole tournament' });
  const tour = page.getByRole('radio', { name: 'Score it. Share it. Settle it.' });
  const save = page.getByRole('button', { name: 'Save for everyone' });
  await expect(page.getByRole('radio', { name: 'Broadcast' })).toBeChecked();
  await expect(tour).toBeChecked();
  // Nothing to save until something changes.
  await expect(save).toBeDisabled();

  await organizer.check();
  await save.click();
  await expect(page.getByRole('status')).toContainText('Saved');
  try {
    // Saved for everyone (who may read it: supabase/tests/site_settings_test.sql).
    expect(psql('select home_layout from public.site_settings')).toBe('organizer');
    await page.reload();
    await expect(organizer).toBeChecked();
  } finally {
    await tour.check();
    await save.click();
    await expect(page.getByRole('status')).toContainText('Saved');
  }
});
