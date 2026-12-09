import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit and edge functions');

const api = process.env.VITE_SUPABASE_URL ?? '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? '';

test('scored balls reach the server, and its live score matches the screen', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('sync'));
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
});
