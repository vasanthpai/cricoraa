import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Sign-in against local Supabase. Emails are caught by Mailpit (supabase start), so tests using
 * this only run when the app was built against a local Supabase (CI, or `pnpm db:start` locally).
 */
const supabaseUrl = process.env.VITE_SUPABASE_URL ?? '';
const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
export const localSupabase = /127\.0\.0\.1|localhost/.test(supabaseUrl) && !process.env.BASE_URL;

async function emailsTo(request: APIRequestContext, to: string) {
  const search = await request.get(`${mailpit}/api/v1/search`, {
    params: { query: `to:"${to}"` },
  });
  return ((await search.json()) as { messages: { ID: string }[] }).messages;
}

/** The newest email to `to`, once there are more than `seen` (so a second sign-in gets its own). */
export async function latestEmail(request: APIRequestContext, to: string, seen = 0) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const messages = await emailsTo(request, to);
    if (messages.length > seen) {
      const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
      return (await message.json()) as { HTML: string };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No email for ${to}`);
}

// Letters only, so the address can never be mistaken for the sign-in code.
export const uniqueEmail = (name: string) =>
  `${name}-${Math.random()
    .toString(36)
    .replace(/[^a-z]/g, '')}@example.com`;

/** The code sits alone in its own paragraph of the email. */
export function codeFrom(html: string): string {
  const match = />\s*(\d{6,8})\s*</.exec(html);
  if (!match) throw new Error(`No sign-in code in the email:\n${html}`);
  return match[1]!;
}

export async function requestLink(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

/** Signs a new user in with the emailed code and waits for the app shell. */
export async function signInWithCode(page: Page, request: APIRequestContext, email: string) {
  await page.goto('/sign-in');
  const seen = (await emailsTo(request, email)).length;
  await requestLink(page, email);
  const { HTML } = await latestEmail(request, email, seen);
  await page.getByLabel('Code').fill(codeFrom(HTML));
  await page.getByRole('button', { name: 'Sign in with code' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
