import { expect, test, type Page } from '@playwright/test';
import { signInFromLink } from './support/invites';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { choose, makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('the organizer sends a scorer link; the scorer starts the match and scores it', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  await signInWithCode(page, request, uniqueEmail('organizer'));
  await makeTeam(page, 'Lions', ['Lalit', 'Lokesh']);
  await makeTeam(page, 'Tigers', ['Tarun', 'Tejas']);
  await page.goto('/tournaments/new');
  await page.getByLabel('Tournament name').fill('Scorer Cup');
  await page.getByRole('button', { name: 'Next' }).click();
  await choose(page, 'T5');
  await page.getByRole('button', { name: 'Change rules' }).click();
  await page.getByLabel('Players per side').fill('2');
  await page.getByRole('checkbox', { name: 'Limit how many overs a bowler can bowl' }).uncheck();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const team of ['Lions', 'Tigers']) await page.getByRole('checkbox', { name: team }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name: 'Scorer Cup' })).toBeVisible();
  await page.getByRole('button', { name: 'Make fixtures' }).click();

  // The organizer can't be at the ground: they send a link for this one match.
  const fixture = page.getByRole('listitem').filter({ hasText: / v / }).first();
  const title = (await fixture.getByText(/ v /).first().textContent()) ?? '';
  await fixture.getByRole('button', { name: 'Scorer link' }).click();
  const panel = page.getByRole('region', { name: 'Scorer' });
  await panel.getByRole('button', { name: 'Make a scorer link' }).click();
  const link = await panel.getByLabel('Scorer link').inputValue();
  expect(link).toMatch(/\/join\/[\w-]{22}$/);

  // The scorer signs in from the link, says they are 18 or older and starts the match.
  const scorer = await signInFromLink(browser, request, link, uniqueEmail('scorer'), {
    before: `Score ${title}?`,
    after: `Score ${title}?`,
  });
  await scorer.getByRole('button', { name: 'Score this match' }).click();
  await expect(scorer.getByRole('alert')).toHaveText('Scorers must be 18 or older.');
  await scorer.getByRole('checkbox', { name: 'I’m 18 or older' }).check();
  await scorer.getByRole('button', { name: 'Score this match' }).click();

  const [first, second] = title.split(' v ') as [string, string];
  for (const team of [first, second]) {
    await expect(scorer.getByRole('heading', { name: `${team} XI` })).toBeVisible();
    await scorer.getByRole('checkbox').nth(0).check();
    await scorer.getByRole('checkbox').nth(1).check();
    await scorer.getByLabel('Captain').selectOption({ index: 1 });
    await scorer.getByRole('button', { name: 'Next' }).click();
  }
  await choose(scorer, first);
  await choose(scorer, 'Bat');
  await scorer.getByRole('button', { name: 'Start match' }).click();
  await scorer.getByRole('link', { name: 'Start scoring' }).click();

  // Their balls reach the server: submit-events accepts the scorer the organizer chose.
  const squads: Record<string, [string, string]> = {
    Lions: ['Lalit', 'Lokesh'],
    Tigers: ['Tarun', 'Tejas'],
  };
  await region(scorer, 'Striker').getByRole('button', { name: squads[first]![0] }).click();
  await region(scorer, 'Non-striker').getByRole('button', { name: squads[first]![1] }).click();
  await region(scorer, 'Opening bowler').getByRole('button', { name: squads[second]![0] }).click();
  await scorer.getByRole('button', { name: 'Start innings', exact: true }).click();
  await scorer.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(scorer.getByText('✓ Synced')).toBeVisible();

  // The match is on the scorer's home page, and the organizer sees that a scorer is set.
  await scorer.goto('/');
  await expect(
    scorer.getByRole('region', { name: 'Matches to score' }).getByRole('link', { name: /Score$/ }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('listitem')
    .filter({ hasText: title })
    .first()
    .getByRole('button', { name: 'Scorer: set' })
    .click();
  await expect(page.getByText('A scorer accepted the link')).toBeVisible();

  // Taking scoring back takes the match off the scorer's list.
  await page.getByRole('button', { name: 'Take scoring back' }).click();
  await expect(page.getByRole('button', { name: 'Make a scorer link' })).toBeVisible();
  await scorer.reload();
  await expect(scorer.getByRole('region', { name: 'Matches to score' })).toHaveCount(0);
});
