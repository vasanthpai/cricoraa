import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';

test.skip(!localSupabase, 'needs a local Supabase');

/** Admins are added by hand in the database, never by the app; locally that is psql. */
function makeAdmin(email: string) {
  if (!/^[a-z-]+@example\.com$/.test(email)) throw new Error(`Unexpected test email ${email}`);
  const sql = `insert into public.platform_admins (user_id) select id from auth.users where email = '${email}'`;
  execFileSync('docker', ['exec', 'supabase_db_cricoraa', 'psql', '-U', 'postgres', '-c', sql]);
}

test('only an admin finds and opens the admin panel', async ({ page, request }) => {
  const email = uniqueEmail('admin');
  await signInWithCode(page, request, email);

  // An ordinary user sees no way in, and the address shows them nothing.
  await page.goto('/account');
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole('link', { name: /Admin/ })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByText('only for the people who run Cricoraa')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Figures' })).toHaveCount(0);

  makeAdmin(email);
  await page.goto('/account');
  await page.getByRole('link', { name: 'Admin panel' }).click();
  await expect(page.getByRole('region', { name: 'Figures' })).toContainText('Matches started');
  // This account was made just now.
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByText(/yesterday by this time/).first()).toBeVisible();
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('row')).toHaveCount(31);
  const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(desktop ? 1 : 0);
  await page.screenshot({ path: `${process.env.SHOTS}/admin-${desktop}.png` });
});
