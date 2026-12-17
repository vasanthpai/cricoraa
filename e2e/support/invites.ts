import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { codeFrom, latestEmail, requestLink } from './local-auth';

/**
 * Another person, on their own phone: opens an invite or hand-over link signed out, signs in
 * from it, and lands back on the link's page.
 */
export async function signInFromLink(
  browser: Browser,
  request: APIRequestContext,
  link: string,
  email: string,
  { before, after }: { before: string; after: string },
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await expect(page.getByRole('heading', { name: before })).toBeVisible();
  await page.getByRole('link', { name: /^Sign in to/ }).click();
  await requestLink(page, email);
  const { HTML } = await latestEmail(request, email);
  await page.getByLabel('Code').fill(codeFrom(HTML));
  await page.getByRole('button', { name: 'Sign in with code' }).click();
  await expect(page.getByRole('heading', { name: after })).toBeVisible();
  return page;
}
