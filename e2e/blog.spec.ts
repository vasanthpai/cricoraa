import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { psql } from './support/db';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { makeTeam } from './support/tournament';

test.skip(!localSupabase, 'needs a local Supabase');

const supabaseUrl = process.env.VITE_SUPABASE_URL ?? '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? '';

function makeAdmin(email: string) {
  if (!/^[a-z-]+@example\.com$/.test(email)) throw new Error(`Unexpected test email ${email}`);
  psql(
    `insert into public.platform_admins (user_id) select id from auth.users where email = '${email}'`,
  );
}

/** What someone without an account gets for this link. */
async function readerSees(request: APIRequestContext, slug: string): Promise<number> {
  const response = await request.get(`${supabaseUrl}/rest/v1/posts`, {
    params: { select: 'slug', slug: `eq.${slug}` },
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as unknown[]).length;
}

async function picture(page: Page, width: number, height: number): Promise<Buffer> {
  const data = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'teal';
      context.fillRect(0, 0, w!, h!);
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    [width, height],
  );
  return Buffer.from(data, 'base64');
}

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

test('an admin writes a post with live stats, adds a cover, schedules, publishes and unpublishes it', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const email = uniqueEmail('writer');
  await signInWithCode(page, request, email);
  makeAdmin(email);

  await page.goto('/admin');
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Blog' }).click();
  await page.getByRole('link', { name: 'New post' }).click();

  const title = `Round-up ${Math.random().toString(36).slice(2, 10)}`;
  const slug = title.toLowerCase().replace(' ', '-');
  const form = page.getByRole('form', { name: 'Post' });
  await form.getByLabel('Title').fill(title);
  await expect(form.getByLabel('Link', { exact: true })).toHaveValue(slug);
  await form.getByLabel('Summary').fill('Who scored most this month.');
  await form
    .getByLabel('Post', { exact: true })
    .fill(
      [
        '## Big night',
        'Lions won by **5 runs**. <script>alert(1)</script>',
        '',
        '```stats',
        'stat: matches',
        'period: all',
        '```',
        '',
        '```stats',
        'leaderboard: catches',
        '```',
      ].join('\n'),
    );

  // The preview follows the text: HTML stays text, a live figure is counted, a broken block says why.
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.getByRole('heading', { name: title })).toBeVisible();
  await expect(preview.getByRole('heading', { name: 'Big night' })).toBeVisible();
  await expect(preview.getByText('<script>alert(1)</script>')).toBeVisible();
  await expect(
    preview.getByRole('region', { name: 'Matches played' }).getByText(/^[\d,]+$/),
  ).toBeVisible();
  await expect(preview.getByRole('alert')).toHaveText(/Stats block: leaderboard: one of/);

  await expect(page.getByText('Save the post to add a cover')).toBeVisible();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/admin\/blog\/[0-9a-f-]{36}$/);
  await expect(form.getByRole('button', { name: 'Saved' })).toBeDisabled();
  expect(await readerSees(request, slug)).toBe(0);

  // The cover is cut to the link-preview size.
  await page.getByLabel('Choose a cover').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: await picture(page, 2400, 1500),
  });
  await expectPicture(page.getByRole('img', { name: 'Cover' }), 1200, 630);

  // Never betting or fantasy tips: the words are pointed out, and publishing asks to confirm.
  await form.getByLabel('Summary').fill('Our fantasy picks for the final.');
  const publish = page.getByRole('region', { name: 'Publish' });
  await expect(page.getByRole('alert').filter({ hasText: '“fantasy”' })).toBeVisible();
  await publish.getByRole('button', { name: 'Publish now' }).click();
  await expect(publish.getByText(/Confirm the post has no betting/)).toBeVisible();
  await form.getByLabel('Summary').fill('Who scored most this month.');
  await expect(page.getByRole('alert').filter({ hasText: '“fantasy”' })).toHaveCount(0);

  // Scheduled for tomorrow: readers don't see it yet.
  const tomorrow = new Date(Date.now() + 24 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  await publish
    .getByLabel('Or at')
    .fill(
      `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T09:00`,
    );
  await publish.getByRole('checkbox').check();
  await publish.getByRole('button', { name: 'Schedule' }).click();
  const scheduled = page.getByRole('region', { name: 'Scheduled' });
  await expect(scheduled.getByText(/Goes out on/)).toBeVisible();
  expect(await readerSees(request, slug)).toBe(0);
  await scheduled.getByRole('button', { name: 'Cancel the schedule' }).click();

  // Out now, for everyone; then taken down at once.
  await publish.getByRole('checkbox').check();
  await publish.getByRole('button', { name: 'Publish now' }).click();
  const published = page.getByRole('region', { name: 'Published' });
  await expect(published.getByText(/Out since/)).toBeVisible();
  expect(await readerSees(request, slug)).toBe(1);

  await page.getByRole('link', { name: '← All posts' }).click();
  await expect(
    page.getByRole('list', { name: 'Posts' }).getByRole('listitem').filter({ hasText: title }),
  ).toContainText('Published');
  await page.getByRole('link', { name: new RegExp(title) }).click();

  await published.getByRole('button', { name: 'Unpublish' }).click();
  await expect(publish.getByRole('button', { name: 'Publish now' })).toBeVisible();
  expect(await readerSees(request, slug)).toBe(0);

  await page.getByRole('button', { name: 'Delete post' }).click();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page).toHaveURL(/\/admin\/blog$/);
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);
});

test('an admin sees who is left out of stats and puts them back', async ({ page, request }) => {
  const email = uniqueEmail('stats-admin');
  await signInWithCode(page, request, email);
  const tag = Math.random().toString(36).slice(2, 10);
  const player = `Leftout ${tag}`;
  await makeTeam(page, `Excl ${tag}`, [player]);
  makeAdmin(email);
  psql(
    `insert into public.excluded_players (player_id) select id from public.players where name = '${player}'`,
  );

  await page.goto('/admin/blog');
  const list = page.getByRole('list', { name: 'Left out of stats' });
  const row = list.getByRole('listitem').filter({ hasText: player });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Put back' }).click();
  await expect(row).toHaveCount(0);
});

test('anyone reads published posts on /blog; drafts and scheduled posts stay hidden', async ({
  page,
  browser,
  request,
}) => {
  const tag = Math.random().toString(36).slice(2, 10);
  const body = [
    '## The final',
    'Read about the [Open Cup](/t/no-such-cup) and its [final](/m/00000000-0000-0000-0000-000000000000).',
    '',
    '```stats',
    'stat: matches',
    'title: Matches on Cricoraa',
    '```',
    '',
    '```stats',
    'leaderboard: catches',
    '```',
  ].join('\n');
  psql(`insert into public.posts (slug, title, summary, body, status, publish_at) values
    ('out-${tag}', 'Out now ${tag}', 'A story for everyone.', $text$${body}$text$, 'published', now() - interval '1 minute'),
    ('later-${tag}', 'Later ${tag}', '', 'Soon.', 'published', now() + interval '1 day'),
    ('draft-${tag}', 'Draft ${tag}', '', 'Not yet.', 'draft', null)`);

  // Someone without an account.
  const reader = await (await browser.newContext()).newPage();
  await reader.goto('/blog');
  const posts = reader.getByRole('list', { name: 'Posts' });
  await expect(posts.getByRole('heading', { name: `Out now ${tag}` })).toBeVisible();
  await expect(posts.getByText(`Later ${tag}`)).toHaveCount(0);
  await expect(posts.getByText(`Draft ${tag}`)).toHaveCount(0);

  await posts.getByRole('link', { name: new RegExp(`Out now ${tag}`) }).click();
  await expect(reader).toHaveURL(new RegExp(`/blog/out-${tag}$`));
  await expect(reader).toHaveTitle(`Out now ${tag} · Cricoraa`);
  await expect(reader.getByRole('heading', { level: 1 })).toHaveText(`Out now ${tag}`);
  await expect(
    reader.getByRole('region', { name: 'Matches on Cricoraa' }).getByText(/^[\d,]+$/),
  ).toBeVisible();
  // A broken block is the writer's business only.
  await expect(reader.getByText(/Stats block:/)).toHaveCount(0);
  const mentioned = reader.getByRole('navigation', { name: 'In this post' });
  await expect(mentioned.getByRole('link')).toHaveText(['Open Cup', 'final']);
  await expect(reader.getByRole('button', { name: 'Share this post' })).toBeVisible();
  await expect(reader.locator('footer').getByRole('link', { name: 'Blog' })).toBeVisible();

  for (const hidden of [`later-${tag}`, `draft-${tag}`]) {
    await reader.goto(`/blog/${hidden}`);
    await expect(reader.getByRole('heading', { name: 'This page isn’t available' })).toBeVisible();
  }
  await reader.close();

  // An admin can open a draft to check it, and is told readers can't.
  const email = uniqueEmail('blog-reader-admin');
  await signInWithCode(page, request, email);
  makeAdmin(email);
  await page.goto(`/blog/draft-${tag}`);
  await expect(page.getByRole('status')).toHaveText(/A draft: only admins can see this page/);
  // The public list never shows drafts, even to admins.
  await page.goto('/blog');
  await expect(page.getByRole('list', { name: 'Posts' }).getByText(`Draft ${tag}`)).toHaveCount(0);
  if (test.info().project.name === 'desktop-chrome') {
    await expect(
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Blog' }),
    ).toHaveAttribute('aria-current', 'page');
  }
});
