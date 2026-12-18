import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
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

function psql(sql: string) {
  execFileSync('docker', ['exec', 'supabase_db_cricoraa', 'psql', '-U', 'postgres', '-c', sql]);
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
  const matchId = /[0-9a-f-]{36}/.exec(page.url())![0];
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const pick = (group: string, name: string) =>
    page.getByRole('region', { name: group, exact: true }).getByRole('button', { name }).click();
  await pick('Striker', 'Lalit');
  await pick('Non-striker', 'Lokesh');
  await pick('Opening bowler', 'Tarun');
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: 'Four', exact: true }).click();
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
    'Refused balls',
    'Scores behind',
    'Quiet live matches',
    'Database size',
  ]);
  await expect(checks).toContainText('Another phone is the scoring phone');

  await page.getByRole('link', { name: 'Matches', exact: true }).click();
  await page.getByLabel('Match link or ID').fill('Lions v Tigers');
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByText('There’s no match ID in that.')).toBeVisible();
  await page.getByLabel('Match link or ID').fill(`https://cricoraa.example/m/${matchId}`);
  await page.getByRole('button', { name: 'Find' }).click();
  const match = page.getByRole('region', { name: 'Match' });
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
