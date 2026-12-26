import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit and edge functions');

const api = process.env.VITE_SUPABASE_URL ?? '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? '';

test('scored balls reach the server, and its live score matches the screen', async ({
  page,
  request,
  browser,
}) => {
  const email = uniqueEmail('sync');
  await signInWithCode(page, request, email);
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  await page
    .getByRole('region', { name: 'Striker', exact: true })
    .getByRole('button', { name: 'Lalit' })
    .click();
  await page
    .getByRole('region', { name: 'Non-striker' })
    .getByRole('button', { name: 'Lokesh' })
    .click();
  await page
    .getByRole('region', { name: 'Opening bowler' })
    .getByRole('button', { name: 'Tarun' })
    .click();
  await page.getByRole('button', { name: 'Start innings' }).click();
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await page.getByRole('button', { name: 'Four' }).click();
  await page.getByRole('button', { name: '0 runs' }).click();
  await expect(page.getByText('Lions 5/0')).toBeVisible();

  // The match is public, so anyone can read its events and snapshot.
  const read = async (path: string) => {
    const response = await request.get(`${api}/rest/v1/${path}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });
    return (await response.json()) as unknown[];
  };
  await expect
    .poll(
      async () => (await read(`match_events?match_id=eq.${matchId}&select=seq&order=seq`)).length,
    )
    .toBe(4);
  const [snapshot] = (await read(
    `match_snapshots?match_id=eq.${matchId}&select=last_seq,state`,
  )) as { last_seq: number; state: { innings: { runs: number; wickets: number }[] } }[];
  expect(snapshot!.last_seq).toBe(3);
  expect(snapshot!.state.innings[0]).toMatchObject({ runs: 5, wickets: 0 });
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // After a restart the home screen leads back to the match.
  await page.goto('/');
  const inProgress = page.getByRole('region', { name: 'In progress on this device' });
  await expect(inProgress).toContainText('Lions 5/0 (0.3 ov)');
  await inProgress.getByRole('link', { name: /Continue scoring/ }).click();
  await expect(page.getByText('Lions 5/0')).toBeVisible();

  // A second phone can't score while the first one is scoring: it waits, showing the score.
  const phone2 = await browser.newContext();
  const page2 = await phone2.newPage();
  await signInWithCode(page2, request, email);
  await page2.goto(`/matches/${matchId}/score`);
  const waiting = page2.getByRole('region', { name: 'Another phone is scoring' });
  await expect(waiting).toContainText('Score now: 5/0 (0.3 ov)');
  await expect(page2.getByRole('button', { name: '1 run', exact: true })).toBeHidden();

  // Phone 1 hands over after confirming and leaves scoring; phone 2 goes in by itself.
  await page.getByRole('button', { name: 'Sync: ✓ Synced' }).click();
  await page.getByRole('button', { name: 'Hand over scoring to my other phone' }).click();
  await page
    .getByRole('alertdialog', { name: 'Hand over scoring?' })
    .getByRole('button', { name: 'Hand over' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/matches/${matchId}$`));
  await expect(page2.getByText('Lions 5/0')).toBeVisible({ timeout: 20_000 });
  await page2.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page2.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();
  await expect
    .poll(async () => (await read(`match_events?match_id=eq.${matchId}&select=seq`)).length)
    .toBe(5);

  // Phone 2 "dies": phone 1 takes over on purpose, starting from the server's balls.
  await page.goto(`/matches/${matchId}/score`);
  await page.getByRole('button', { name: 'Other phone off or lost? Take over scoring' }).click();
  await page
    .getByRole('alertdialog', { name: 'Take over scoring?' })
    .getByRole('button', { name: 'Take over' })
    .click();
  await expect(page.getByText('Lions 6/0')).toBeVisible();

  // Phone 2 comes back: it can't add balls any more.
  await page2.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(
    page2.getByRole('heading', { name: 'Scoring moved to your other phone' }),
  ).toBeVisible();
  await expect(page2.getByRole('alert')).toContainText('1 ball scored here wasn’t sent');
  await expect
    .poll(async () => (await read(`match_events?match_id=eq.${matchId}&select=seq`)).length)
    .toBe(5);
  await phone2.close();
});
