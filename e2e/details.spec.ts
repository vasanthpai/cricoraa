import { expect, test, type Locator, type Page } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { makeTeam, newTournament } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

/** A picture drawn in the page, so the test needs no image files. */
async function picture(page: Page, width: number, height: number): Promise<Buffer> {
  const data = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'teal';
      context.fillRect(0, 0, w!, h!);
      context.fillStyle = 'gold';
      context.fillRect(w! / 4, h! / 4, w! / 2, h! / 2);
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    [width, height],
  );
  return Buffer.from(data, 'base64');
}

const upload = (page: Page, label: string, buffer: Buffer, mimeType = 'image/png') =>
  page.getByLabel(`Choose a ${label}`).setInputFiles({ name: 'picture.png', mimeType, buffer });

/** The picture really loads, at this size. */
async function expectPicture(image: Locator, width: number, height: number) {
  await expect
    .poll(() =>
      image.evaluate((el) => [
        (el as HTMLImageElement).naturalWidth,
        (el as HTMLImageElement).naturalHeight,
      ]),
    )
    .toEqual([width, height]);
}

test('a team has a logo, colour, captain and player details; its contact stays private', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('details'));
  await makeTeam(page, 'Royal Strikers', ['Ravi Kumar', 'Imran Shaikh']);

  await page.getByRole('button', { name: 'Edit team' }).click();
  const logo = page.getByRole('group', { name: 'Logo' });
  await expect(logo).toContainText('RS');
  await upload(page, 'logo', Buffer.from('not a picture'));
  await expect(logo.getByRole('alert')).toContainText('Couldn’t read this picture');
  await upload(page, 'logo', await picture(page, 800, 400));
  await expect(logo.getByRole('button', { name: 'Change logo' })).toBeVisible();
  await expectPicture(logo.locator('img'), 320, 160);

  const form = page.getByRole('form', { name: 'Edit team' });
  await form.getByLabel('Team colour').fill('#c2185b');
  await form.getByLabel('Home ground or area').fill('Azad Maidan');
  await form.getByLabel('Captain').selectOption({ label: 'Imran Shaikh' });
  await form.getByLabel('Contact name').fill('Imran');
  await form.getByLabel('Phone').fill('call me');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter a phone number');
  await form.getByLabel('Phone').fill('+91 98765 43210');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: '+91 98765 43210' })).toBeVisible();

  await page.getByRole('button', { name: 'Edit Imran Shaikh' }).click();
  const player = page.getByRole('form', { name: 'Edit Imran Shaikh' });
  await player.getByLabel('Role').selectOption('All-rounder');
  await player.getByLabel('Batting').selectOption('Bats left');
  await player.getByLabel('Bowling').selectOption('Leg spin');
  await player.getByLabel('Jersey number').fill('7');
  await player.getByRole('button', { name: 'Save' }).click();
  const squad = page.getByRole('region', { name: 'Squad' });
  await expect(squad).toContainText('Imran Shaikh (c)');
  await expect(squad).toContainText('#7 · All-rounder · Bats left · Leg spin');

  await page.reload();
  await expect(page.getByText('Azad Maidan')).toBeVisible();
  await expect(page.getByRole('link', { name: '+91 98765 43210' })).toBeVisible();

  // Someone else signed in sees the team, and no contact.
  const other = await browser.newContext();
  const visitor = await other.newPage();
  await signInWithCode(visitor, request, uniqueEmail('visitor'));
  await visitor.goto(new URL(page.url()).pathname);
  await expect(visitor.getByText('Azad Maidan')).toBeVisible();
  await expect(visitor.getByText('98765')).toHaveCount(0);
  await expect(visitor.getByRole('button', { name: 'Edit team' })).toHaveCount(0);
  await other.close();

  // Clearing the contact and removing the logo.
  await page.getByRole('button', { name: 'Edit team' }).click();
  await page.getByRole('button', { name: 'Remove logo' }).click();
  await expect(logo.locator('img')).toHaveCount(0);
  await form.getByLabel('Contact name').fill('');
  await form.getByLabel('Phone').fill('');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: /Royal Strikers/ })).toBeVisible();
  await expect(page.getByText('Only you can see this')).toHaveCount(0);
});

test('a tournament page shows its banner, logo, organizer, prizes and rules to everyone', async ({
  page,
  request,
  browser,
}) => {
  await signInWithCode(page, request, uniqueEmail('cup'));
  const slug = await newTournament(page, 'Ward Cup', ['Lions', 'Tigers']);
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page.getByRole('heading', { name: 'Ward Cup' })).toBeVisible();

  await page.getByRole('link', { name: 'Edit details' }).click();
  await upload(page, 'logo', await picture(page, 600, 600));
  await expectPicture(page.getByRole('img', { name: 'Logo' }), 320, 320);
  await upload(page, 'banner', await picture(page, 1500, 1000));
  await expectPicture(page.getByRole('img', { name: 'Banner' }), 1200, 400);

  const form = page.getByRole('form', { name: 'Details' });
  await form.getByLabel('Tournament name').fill('Ward 5 Cup');
  await form.getByLabel('Organized by').fill('Ward 5 Cricket Club');
  await form.getByLabel('Ball').selectOption('Tennis ball');
  await form.getByLabel('Prizes').fill('Winners: ₹10,000\nRunners-up: ₹5,000');
  await form.getByLabel('Rules and notes').fill('One tip, one hand is out');
  await form.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByRole('heading', { name: 'Ward 5 Cup' })).toBeVisible();

  const visitors = await browser.newContext();
  const visitor = await visitors.newPage();
  await visitor.goto(`/t/${slug}`);
  await expect(visitor.getByText('Organized by Ward 5 Cricket Club')).toBeVisible();
  await expect(visitor.getByText('Tennis ball', { exact: false }).first()).toBeVisible();
  await expectPicture(visitor.locator('header img').first(), 1200, 400);
  await visitor.getByText('Prizes').click();
  await expect(visitor.getByText('Runners-up: ₹5,000')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Edit details' })).toHaveCount(0);
  await visitors.close();
});
