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
  const inProgress = page.getByRole('region', { name: 'In progress on this phone' });
  await expect(inProgress).toContainText('Lions 5/0 (0.3 ov)');
  await inProgress.getByRole('link', { name: /Continue scoring/ }).click();
  await expect(page.getByText('Lions 5/0')).toBeVisible();

  // A second phone loads the match from the server; the first still holds scoring.
  const phone2 = await browser.newContext();
  const page2 = await phone2.newPage();
  await signInWithCode(page2, request, email);
  await page2.goto(`/matches/${matchId}/score`);
  await expect(page2.getByText('Lions 5/0')).toBeVisible();
  const status = page2.getByRole('button', { name: 'Sync: Another phone is scoring this match' });
  await expect(status).toBeVisible();

  // The first phone hands over; the second takes over and scores.
  await page.getByRole('button', { name: 'Sync: ✓ Synced' }).click();
  await page.getByRole('button', { name: 'Hand over scoring to my other phone' }).click();
  await expect(page.getByRole('button', { name: 'Sync: Scoring handed over' })).toBeVisible();
  await status.click();
  await page2.getByRole('button', { name: /Try again|Take over scoring/ }).click();
  await page2.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page2.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();
  await expect
    .poll(async () => (await read(`match_events?match_id=eq.${matchId}&select=seq`)).length)
    .toBe(5);
  await phone2.close();
});
