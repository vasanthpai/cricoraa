import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Realtime and edge functions');

test.setTimeout(90_000);

test('the big screen follows the match, and the scorer prints a QR card', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('screen'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
  await page.waitForURL(/\/matches\/([^/]+)\/score/);
  const matchId = /\/matches\/([^/]+)\/score/.exec(page.url())![1]!;

  // A TV at the ground: a fresh browser, not signed in.
  const tv = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const waiting = await tv.newPage();
  await waiting.goto(`/screen/${matchId}`);
  await expect(waiting.getByText(/won the toss and chose to/i)).toBeVisible();
  await expect(waiting.getByText('Waiting for the first ball')).toBeVisible();
  await expect(
    waiting.getByRole('img', { name: 'QR code for this match’s live page' }),
  ).toBeVisible();
  await waiting.close();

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
  await page.getByRole('button', { name: 'Four' }).click();
  await expect(page.getByRole('button', { name: 'Sync: ✓ Synced' })).toBeVisible();

  const screen = await tv.newPage();
  await screen.goto(`/screen/${matchId}?layout=feed`);
  await expect(screen.getByText('4/0', { exact: true })).toBeVisible();
  await expect(screen.getByRole('region', { name: 'Ball by ball' })).toContainText('FOUR');
  // The four was there before the screen opened: old news, no takeover.
  await expect(screen.getByRole('status')).toHaveCount(0);

  // Realtime can miss the first change on a freshly started server; the backup poll covers it.
  await page.getByRole('button', { name: 'Six' }).click();
  // Whether the six takeover is showing or has gone, the new score is on screen.
  await expect(screen.locator('body')).toContainText('10/0', { timeout: 45_000 });
  await tv.close();

  // The organizer finds the link and the card on the match page.
  await page.goto(`/matches/${matchId}`);
  await page.getByText('Big screen and QR card for the ground').click();
  await page.getByRole('radio', { name: 'Score with ball by ball' }).check();
  await page.getByLabel('Fours, sixes and wickets fill the screen for a moment').uncheck();
  await expect(page.getByText(`/screen/${matchId}?layout=feed&moments=off`)).toBeVisible();
  await page.getByRole('link', { name: 'Print a QR card for the scorer’s table ›' }).click();
  await expect(page.getByRole('img', { name: /^QR code for .+ v .+$/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
});
