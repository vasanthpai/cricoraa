import { expect, test, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase');

const api = process.env.VITE_SUPABASE_URL ?? '';
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('a finished public match gets a card for its link preview', async ({ page, request }) => {
  await signInWithCode(page, request, uniqueEmail('card'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;
  const card = `${api}/storage/v1/object/public/images/matches/${matchId}.jpg`;
  await region(page, 'Striker').getByRole('button', { name: 'Lalit' }).click();
  await region(page, 'Non-striker').getByRole('button', { name: 'Lokesh' }).click();
  await region(page, 'Opening bowler').getByRole('button', { name: 'Tarun' }).click();
  await tap(page, 'Start innings');
  await tap(page, 'Four, 4 runs');
  await expect(page.getByText('✓ Synced')).toBeVisible();
  expect((await request.head(card)).status()).not.toBe(200);

  await tap(page, 'Rain or end the match');
  const sheet = region(page, 'Rain or end the match');
  await sheet.getByRole('button', { name: /^No result/ }).click();
  await sheet.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('No result').first()).toBeVisible();

  // Made on the phone and uploaded once the match is over: wide, and small enough for WhatsApp.
  await expect.poll(async () => (await request.head(card)).status(), { timeout: 15_000 }).toBe(200);
  const image = await request.get(card);
  expect(image.headers()['content-type']).toBe('image/jpeg');
  const bytes = await image.body();
  expect(bytes.length).toBeLessThan(250_000);
  const size = await page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    return [bitmap.width, bitmap.height];
  }, card);
  expect(size).toEqual([1200, 630]);
});
