import { expect, test } from '@playwright/test';
import {
  codeFrom,
  latestEmail,
  localSupabase,
  requestLink,
  signInWithCode,
  uniqueEmail,
} from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase with Mailpit');

test.describe('sign-in', () => {
  test('a signed-out visitor is sent to sign-in, and the magic link brings them back', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('link');
    await page.goto('/account');
    await expect(page).toHaveURL(/\/sign-in$/);
    await requestLink(page, email);

    const { HTML } = await latestEmail(request, email);
    const link = /href="([^"]+)"/.exec(HTML)![1]!.replaceAll('&amp;', '&');
    await page.goto(link);

    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText(email)).toBeVisible();
  });

  test('the code from the email signs in too, and sign out returns home', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('code');
    await page.goto('/sign-in');
    await requestLink(page, email);

    const { HTML } = await latestEmail(request, email);
    await page.getByLabel('Code').fill(codeFrom(HTML));
    await page.getByRole('button', { name: 'Sign in with code' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

    await page.getByRole('link', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  });

  test('a wrong code shows a clear error', async ({ page }) => {
    await page.goto('/sign-in');
    await requestLink(page, uniqueEmail('wrong'));
    await page.getByLabel('Code').fill('000000');
    await page.getByRole('button', { name: 'Sign in with code' }).click();
    await expect(page.getByRole('alert')).toContainText('wrong or has expired');
  });

  test('an expired link shows a clear error', async ({ page }) => {
    await page.goto('/auth/callback?error=access_denied&error_code=otp_expired');
    await expect(page.getByRole('alert')).toContainText('expired');
  });

  test('the session survives a reload', async ({ page, request }) => {
    await signInWithCode(page, request, uniqueEmail('reload'));

    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});
