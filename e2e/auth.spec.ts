import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Sign-in against local Supabase. Emails are caught by Mailpit (supabase start), so this only
 * runs when the app was built against a local Supabase (CI, or `pnpm db:start` locally).
 */
const supabaseUrl = process.env.VITE_SUPABASE_URL ?? '';
const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
const local = /127\.0\.0\.1|localhost/.test(supabaseUrl) && !process.env.BASE_URL;

test.skip(!local, 'needs a local Supabase with Mailpit');

async function latestEmail(request: APIRequestContext, to: string) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const search = await request.get(`${mailpit}/api/v1/search`, {
      params: { query: `to:"${to}"` },
    });
    const { messages } = (await search.json()) as { messages: { ID: string }[] };
    if (messages.length > 0) {
      const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
      return (await message.json()) as { HTML: string };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No email for ${to}`);
}

// Letters only, so the address can never be mistaken for the sign-in code.
const uniqueEmail = (name: string) =>
  `${name}-${Math.random()
    .toString(36)
    .replace(/[^a-z]/g, '')}@example.com`;

/** The code sits alone in its own paragraph of the email. */
function codeFrom(html: string): string {
  const match = />\s*(\d{6,8})\s*</.exec(html);
  if (!match) throw new Error(`No sign-in code in the email:\n${html}`);
  return match[1]!;
}

async function requestLink(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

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
    const email = uniqueEmail('reload');
    await page.goto('/sign-in');
    await requestLink(page, email);
    const { HTML } = await latestEmail(request, email);
    await page.getByLabel('Code').fill(codeFrom(HTML));
    await page.getByRole('button', { name: 'Sign in with code' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});
