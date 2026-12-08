import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test('score an over, change bowler, undo, and keep the score after a reload', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('scorer'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();

  // Openers and the opening bowler.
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

  // One over: 1, 4, dot, 6, 2, 1. Strike rotates on the odd runs.
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page.getByText('+1 to Lalit')).toBeVisible();
  await page.getByRole('button', { name: 'Four' }).click();
  await expect(page.getByText('+4 to Lokesh')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo 4 by Lokesh' })).toBeVisible();
  await page.getByRole('button', { name: '0 runs' }).click();
  await page.getByRole('button', { name: 'Six' }).click();
  await page.getByRole('button', { name: '2 runs' }).click();
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page.getByText('Lions 14/0')).toBeVisible();
  await expect(page.getByRole('list', { name: 'This over' }).getByRole('listitem')).toHaveText([
    '1',
    '4',
    '•',
    '6',
    '2',
    '1',
  ]);

  // End of over: the last bowler is blocked, with the reason.
  const picker = page.getByRole('region', { name: 'Who bowls the next over?' });
  await expect(picker.getByRole('button', { name: /^Tarun/ })).toBeDisabled();
  await expect(picker.getByText(/A bowler cannot bowl two overs in a row/)).toBeVisible();
  await picker.getByRole('button', { name: /^Tejas/ }).click();

  // Undo the bowler change, then choose again.
  await page.getByRole('button', { name: 'Undo Tejas to bowl' }).click();
  await page
    .getByRole('region', { name: 'Who bowls the next over?' })
    .getByRole('button', { name: /^Tejas/ })
    .click();

  // Lokesh is on strike after the end-of-over swap.
  await expect(page.getByLabel('Striker', { exact: true })).toContainText('Lokesh');
  await page.getByRole('button', { name: 'Four' }).click();
  await expect(page.getByText('Lions 18/0')).toBeVisible();

  // Saved on the phone: a reload brings back the same score.
  await page.reload();
  await expect(page.getByText('Lions 18/0')).toBeVisible();
  await expect(page.getByText('1.1 ov')).toBeVisible();
  await page.getByRole('link', { name: '← Match' }).click();
  await expect(page.getByRole('link', { name: 'Continue scoring' })).toBeVisible();
});
