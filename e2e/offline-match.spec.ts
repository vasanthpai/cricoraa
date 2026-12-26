import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit and edge functions');

const api = process.env.VITE_SUPABASE_URL ?? '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? '';

// One T5 match, 3 a side, on a phone, with the network off for two overs and a reload offline.
test('a full T5 match with the network off mid-innings', async ({
  page,
  request,
  context,
}, info) => {
  test.skip(info.project.name !== 'mobile-chrome', 'the scorer uses a phone');
  test.setTimeout(180_000);

  const tap = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const runs = async (...balls: number[]) => {
    for (const r of balls) {
      if (r === 4) await tap('Four, 4 runs');
      else if (r === 6) await tap('Six, 6 runs');
      else await tap(`${r} run${r === 1 ? '' : 's'}`);
    }
  };
  const bowler = (name: string) =>
    page
      .getByRole('region', { name: 'Who bowls the next over?' })
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
  const score = (text: string) => expect(page.getByText(text, { exact: true })).toBeVisible();

  await signInWithCode(page, request, uniqueEmail('offline'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;
  await openers(page, 'Lalit', 'Lokesh', 'Tarun');

  // Over 1 (Tarun): 1, 4, a wide, two dots, a no-ball, 2 on the free hit, 1.
  await runs(1, 4);
  await tap('Wide');
  await page
    .getByRole('region', { name: 'Wide' })
    .getByRole('button', { name: 'Wide only' })
    .click();
  await runs(0, 0);
  await tap('No-ball');
  await page
    .getByRole('region', { name: 'No-ball' })
    .getByRole('button', { name: 'No-ball only' })
    .click();
  await runs(2, 1);
  await score('Lions 10/0');

  // Over 2 (Tejas): five dots and a wicket off the last ball.
  await bowler('Tejas');
  await runs(0, 0, 0, 0, 0);
  await tap('WICKET');
  const sheet = page.getByRole('region', { name: 'Wicket' });
  await sheet.getByRole('radio', { name: /^Bowled/ }).click();
  await sheet.getByRole('button', { name: /^OUT/ }).click();
  await page
    .getByRole('region', { name: 'Who comes in to bat?' })
    .getByRole('button', { name: 'Liyakat' })
    .click();
  await score('Lions 10/1');
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // The network goes. The app is cached by its service worker, so it survives a reload.
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null);
  await context.setOffline(true);

  // Over 3 (Tarun), offline: six singles.
  await bowler('Tarun');
  await runs(1, 1, 1, 1, 1, 1);
  await score('Lions 16/1');
  await expect(page.getByRole('button', { name: /^Sync: Offline/ })).toBeVisible();

  // Reload with no network: same match, same score, carry on.
  await page.reload();
  await score('Lions 16/1');

  // Over 4 (Tejas), still offline: six twos.
  await bowler('Tejas');
  await runs(2, 2, 2, 2, 2, 2);
  await score('Lions 28/1');

  // Back online: everything saved on the phone reaches the server.
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible({
    timeout: 30_000,
  });

  // Over 5 (Tarun): a maiden ends the innings. Target 29.
  await bowler('Tarun');
  await runs(0, 0, 0, 0, 0, 0);
  await expect(page.getByText('Tigers need 29 to win.')).toBeVisible();

  // The chase: five sixes off Lalit.
  await openers(page, 'Tarun', 'Tejas', 'Lalit');
  await runs(6, 6, 6, 6, 6);
  await expect(page.getByText('Tigers won by 2 wickets with 25 balls left').last()).toBeVisible();
  // After the result the header says so, with no chase left to show.
  const scoreHeader = page.getByRole('region', { name: 'Score' });
  await expect(scoreHeader).toContainText('Match over: Tigers won by 2 wickets with 25 balls left');
  await expect(scoreHeader).not.toContainText('Need');
  await expect(scoreHeader).not.toContainText('RRR');
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  // The summary card is made on the phone, so it works without signal at the ground.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Share summary card' }).click();
  const card = page.getByRole('dialog', { name: 'Match summary card' });
  const image = card.getByRole('img', {
    name: 'Lions v Tigers. Tigers won by 2 wickets with 25 balls left.',
  });
  await expect(image).toBeVisible();
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080);
  // Headless Chromium can't share files, so it downloads; a phone shares (or downloads).
  const downloading = page.waitForEvent('download');
  await card.getByRole('link', { name: /^Download/ }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('lions-v-tigers-cricoraa.png');
  const stream = await download.createReadStream();
  const [header] = (await stream.toArray()) as Buffer[];
  expect([...header!.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]); // PNG signature
  await card.getByRole('button', { name: 'Close' }).click();
  await context.setOffline(false);

  // The server holds exactly the phone's events, and its live score and result match.
  const localEvents = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('cricoraa');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('outbox').objectStore('outbox').count();
          count.onsuccess = () => resolve(count.result);
        };
      }),
  );
  const read = async <T>(path: string) => {
    const response = await request.get(`${api}/rest/v1/${path}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });
    return (await response.json()) as T;
  };
  const events = await read<unknown[]>(`match_events?match_id=eq.${matchId}&select=seq`);
  expect(events).toHaveLength(localEvents);
  const [snapshot] = await read<
    {
      last_seq: number;
      result: { kind: string; winner: string };
      state: { innings: { runs: number; wickets: number; legalBalls: number }[] };
    }[]
  >(`match_snapshots?match_id=eq.${matchId}&select=last_seq,result,state`);
  expect(snapshot!.last_seq).toBe(localEvents - 1);
  expect(snapshot!.result).toMatchObject({ kind: 'win', winner: 'away' });
  expect(snapshot!.state.innings.map((i) => [i.runs, i.wickets, i.legalBalls])).toEqual([
    [28, 1, 30],
    [30, 0, 5],
  ]);
  const [match] = await read<{ status: string }[]>(`matches?id=eq.${matchId}&select=status`);
  expect(match!.status).toBe('completed');
});

async function openers(page: Page, striker: string, nonStriker: string, bowler: string) {
  await page
    .getByRole('region', { name: 'Striker', exact: true })
    .getByRole('button', { name: striker })
    .click();
  await page
    .getByRole('region', { name: 'Non-striker' })
    .getByRole('button', { name: nonStriker })
    .click();
  await page
    .getByRole('region', { name: 'Opening bowler' })
    .getByRole('button', { name: bowler })
    .click();
  await page.getByRole('button', { name: 'Start innings' }).click();
}
