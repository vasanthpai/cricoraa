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

test('extras: a wide, a no-ball with a free hit, byes, penalty runs and an undo', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('extras'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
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

  // Wide plus a run: 2 runs, not a legal ball, the batters crossed.
  await page.getByRole('button', { name: 'Wide', exact: true }).click();
  await page.getByRole('region', { name: 'Wide' }).getByRole('button', { name: '+1 run' }).click();
  await expect(page.getByText('Wide · 2 runs')).toBeVisible();
  await expect(page.getByText('Lions 2/0')).toBeVisible();
  await expect(page.getByText('0.0 ov')).toBeVisible();

  // No-ball hit for four by Lokesh: 5 runs and a free hit.
  await page.getByRole('button', { name: 'No-ball', exact: true }).click();
  await page
    .getByRole('region', { name: 'No-ball' })
    .getByRole('button', { name: '+4 (boundary)' })
    .click();
  await expect(page.getByText('No-ball · +4 to Lokesh · Free hit next')).toBeVisible();
  await expect(page.getByText('Lions 7/0')).toBeVisible();
  await expect(page.getByText('FREE HIT', { exact: true })).toBeVisible();

  // The free hit is used up by the next legal ball.
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page.getByText('FREE HIT', { exact: true })).toBeHidden();

  // Two byes, then undo them.
  await page.getByRole('button', { name: 'Bye', exact: true }).click();
  await page.getByRole('region', { name: 'Byes' }).getByRole('button', { name: '2' }).click();
  await expect(page.getByText('Lions 10/0')).toBeVisible();
  await page.getByRole('button', { name: 'Undo 2b' }).click();
  await expect(page.getByText('Lions 8/0')).toBeVisible();
  await expect(page.getByRole('list', { name: 'This over' }).getByRole('listitem')).toHaveText([
    '2wd',
    'nb4',
    '1',
  ]);

  // Five penalty runs to the batting side.
  await page.getByRole('button', { name: 'More runs' }).click();
  await page.getByRole('button', { name: 'Penalty runs' }).click();
  await page.getByRole('button', { name: /5 to Lions/ }).click();
  await expect(page.getByText('Lions 13/0')).toBeVisible();
});

test('wickets: free-hit rules, a catch with undo, a run out with crossing, all out', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('wickets'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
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

  // A wide and a no-ball.
  await page.getByRole('button', { name: 'Wide', exact: true }).click();
  await page
    .getByRole('region', { name: 'Wide' })
    .getByRole('button', { name: 'Wide only' })
    .click();
  await page.getByRole('button', { name: 'No-ball', exact: true }).click();
  await page
    .getByRole('region', { name: 'No-ball' })
    .getByRole('button', { name: 'No-ball only' })
    .click();
  await expect(page.getByText('Lions 2/0')).toBeVisible();

  // On the free hit, bowled is greyed out with the reason; run out is still possible.
  await page.getByRole('button', { name: 'WICKET', exact: true }).click();
  const sheet = page.getByRole('region', { name: 'Wicket' });
  await expect(sheet.getByRole('radio', { name: /^Bowled/ })).toBeDisabled();
  await expect(sheet.getByRole('radio', { name: /^Bowled/ })).toContainText(
    'Not out on a free hit',
  );
  await expect(sheet.getByRole('radio', { name: /^Run out/ })).toBeEnabled();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: '0 runs' }).click();

  // Caught: the OUT button reads like the scorecard.
  await page.getByRole('button', { name: 'WICKET', exact: true }).click();
  await sheet.getByRole('radio', { name: /^Caught/ }).click();
  await sheet
    .getByRole('radiogroup', { name: 'Fielder' })
    .getByRole('radio', { name: 'Tejas' })
    .click();
  await sheet.getByRole('button', { name: 'OUT — Lalit c Tejas b Tarun' }).click();
  await expect(page.getByText('OUT! Lalit c Tejas b Tarun')).toBeVisible();
  await expect(page.getByText('Lions 2/1')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Who comes in to bat?' })).toBeVisible();

  // Undo the wicket, then take the catch again and bring in the new batter.
  await page.getByRole('button', { name: 'Undo W Lalit' }).click();
  await expect(page.getByText('Lions 2/0')).toBeVisible();
  await page.getByRole('button', { name: 'WICKET', exact: true }).click();
  await sheet.getByRole('radio', { name: /^Caught/ }).click();
  await sheet
    .getByRole('radiogroup', { name: 'Fielder' })
    .getByRole('radio', { name: 'Tejas' })
    .click();
  await sheet.getByRole('button', { name: /^OUT/ }).click();
  await page
    .getByRole('region', { name: 'Who comes in to bat?' })
    .getByRole('button', { name: 'Liyakat' })
    .click();
  await expect(page.getByLabel('Striker', { exact: true })).toContainText('Liyakat');

  // Run out of the non-striker after one run, batters crossed: 3 a side, so all out.
  await page.getByRole('button', { name: 'WICKET', exact: true }).click();
  await sheet.getByRole('radio', { name: /^Run out/ }).click();
  await sheet
    .getByRole('radiogroup', { name: 'Who is out?' })
    .getByRole('radio', { name: 'Lokesh' })
    .click();
  await sheet
    .getByRole('radiogroup', { name: 'Runs completed' })
    .getByRole('radio', { name: '1' })
    .click();
  await sheet
    .getByRole('radiogroup', { name: 'Had they crossed?' })
    .getByRole('radio', { name: 'Yes' })
    .click();
  await sheet
    .getByRole('radiogroup', { name: 'Fielder' })
    .getByRole('radio', { name: 'Tanmay' })
    .click();
  await sheet.getByRole('button', { name: 'OUT — Lokesh run out (Tanmay)' }).click();

  // The chase starts.
  await expect(page.getByText('Tigers need 4 to win.')).toBeVisible();
  await expect(page.getByText('Tigers bat')).toBeVisible();

  // The scorecard matches the paper book: how out, extras, total and fall of wickets.
  await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
  const innings = page.getByRole('region', { name: 'Lions innings' });
  const batting = innings.getByRole('table', { name: 'Lions innings batting' });
  await expect(batting.getByRole('row', { name: /^Lalit/ })).toContainText('c Tejas b Tarun');
  await expect(batting.getByRole('row', { name: /^Lokesh/ })).toContainText('run out (Tanmay)');
  await expect(batting.getByRole('row', { name: /^Liyakat/ })).toContainText('not out');
  await expect(innings).toContainText('Extras2 (wd 1, nb 1, b 0, lb 0)');
  await expect(innings).toContainText('Total3/2 (0.3 ov, RR 6.00)');
  await expect(innings).toContainText('Fall of wickets: 1-2 (Lalit, 0.2), 2-3 (Lokesh, 0.3)');
  await expect(
    innings
      .getByRole('table', { name: 'Lions innings bowling' })
      .getByRole('row', { name: /^Tarun/ }),
  ).toContainText('Tarun0.3031');

  // Over by over: every delivery labelled, with the runs and the score.
  await page.getByRole('tab', { name: 'Overs' }).click();
  const firstOver = innings.getByRole('listitem', { name: 'Over 1' });
  await expect(firstOver).toContainText('3 runs · 3/2');
  await expect(firstOver.getByRole('listitem')).toHaveText(['wd', 'nb', '•', 'W', 'W']);

  // Commentary, newest first: the innings end above the catch.
  await page.getByRole('tab', { name: 'Commentary' }).click();
  const comms = page.getByRole('list', { name: 'Commentary' });
  await expect(comms.getByRole('listitem').first()).toHaveText(
    'Lions innings ends: 3/2 (0.3 ov), all out.',
  );
  await expect(comms).toContainText('Tarun to Lalit, OUT! Lalit c Tejas b Tarun');
  await expect(comms).toContainText('Lions innings begins: Lalit and Lokesh open, Tarun to bowl.');

  // Back to scoring, and the match page shows the same card.
  await page.getByRole('button', { name: 'Back to scoring' }).click();
  await page.getByRole('link', { name: '← Match' }).click();
  await page.getByRole('tab', { name: 'Scorecard' }).click();
  await expect(
    page.getByRole('region', { name: 'Scorecard so far' }).getByRole('region', {
      name: 'Lions innings',
    }),
  ).toContainText('3/2');
});

test('edit an earlier ball: a four that was a six, a dot that was a catch, then undo', async ({
  page,
  request,
}) => {
  await signInWithCode(page, request, uniqueEmail('editor'));
  await setUpMatch(page);
  await page.getByRole('link', { name: 'Start scoring' }).click();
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

  // Over 1: a four and five dots by Lalit. Over 2 starts with a single by Lokesh.
  await page.getByRole('button', { name: 'Four' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '0 runs' }).click();
  await page
    .getByRole('region', { name: 'Who bowls the next over?' })
    .getByRole('button', { name: /^Tejas/ })
    .click();
  await page.getByRole('button', { name: '1 run', exact: true }).click();
  await expect(page.getByText('Lions 5/0')).toBeVisible();

  // The four was a six: one tap on the ball, score it again, check, save.
  await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
  await page.getByRole('tab', { name: 'Overs' }).click();
  await page.getByRole('button', { name: 'Edit over 1 delivery 1: 4' }).click();
  await expect(page.getByText('Scored as 4.')).toBeVisible();
  await page.getByRole('button', { name: 'Six' }).click();
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('Ball 0.1: 4 → 6');
  await expect(preview).toContainText('Lions innings: 5/0 (1.1 ov) → 7/0 (1.1 ov)');
  await preview.getByRole('button', { name: 'Save change' }).click();
  await expect(page.getByText('Ball 0.1 changed')).toBeVisible();

  // The second ball was a catch: the app asks who came in, and gives them the later balls.
  await page.getByRole('tab', { name: 'Overs' }).click();
  await page.getByRole('button', { name: 'Edit over 1 delivery 2: •' }).click();
  await page.getByRole('button', { name: 'WICKET', exact: true }).click();
  const sheet = page.getByRole('region', { name: 'Wicket' });
  await sheet.getByRole('radio', { name: /^Caught/ }).click();
  await sheet
    .getByRole('radiogroup', { name: 'Fielder' })
    .getByRole('radio', { name: 'Tejas' })
    .click();
  await sheet.getByRole('button', { name: 'OUT — Lalit c Tejas b Tarun' }).click();
  await page.getByRole('button', { name: 'Liyakat' }).click();
  await expect(preview).toContainText('Lalit 6* (6) → 6 (2), c Tejas b Tarun');
  await expect(preview).toContainText('Liyakat — → 0* (4)');
  await preview.getByRole('button', { name: 'Save change' }).click();
  await expect(page.getByText('Ball 0.2 changed')).toBeVisible();

  // Back on the scoring screen the score has the wicket; Undo takes the whole edit back.
  await page.getByRole('button', { name: 'Back to scoring' }).click();
  await expect(page.getByText('Lions 7/1')).toBeVisible();
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(page.getByText('Lions 7/0')).toBeVisible();

  // The Changes tab keeps the record of all three, in order.
  await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
  await page.getByRole('tab', { name: 'Changes' }).click();
  await expect(page.getByRole('region', { name: 'Changes' }).getByRole('listitem')).toHaveText([
    'Lions innings, ball 0.1: four changed to six',
    'Lions innings, ball 0.2: no run changed to Lalit out, c Tejas b Tarun, and the balls after it updated',
    'Lions innings, ball 0.2: the change was undone',
  ]);
});
