import { expect, test, type Page } from '@playwright/test';
import { psql } from './support/db';
import { localSupabase, signInWithCode, uniqueEmail } from './support/local-auth';
import { setUpMatch } from './support/match';

test.skip(!localSupabase, 'needs a local Supabase');

const api = process.env.VITE_SUPABASE_URL ?? '';
const apikey = process.env.VITE_SUPABASE_ANON_KEY ?? '';

const accessToken = (page: Page) =>
  page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem('cricoraa.auth')!) as { access_token: string }).access_token,
  );

/** Every table of the database, Supabase's own included, that has this text in any row. */
function tablesWith(text: string): string {
  if (!/^[\w@.+/ -]+$/.test(text)) throw new Error(`Unexpected text ${text}`);
  return psql(`
    create or replace function pg_temp.tables_with() returns text language plpgsql as $$
    declare t record; hit boolean; found_in text := '';
    begin
      for t in select schemaname s, tablename n from pg_tables
               where schemaname in ('public', 'auth', 'storage') loop
        execute format('select exists (select 1 from %I.%I x where x::text ilike %L)',
          t.s, t.n, '%${text}%') into hit;
        if hit then found_in := found_in || t.s || '.' || t.n || ' '; end if;
      end loop;
      return found_in;
    end $$;
    select pg_temp.tables_with();`);
}

test('a deleted account leaves no trace of the person anywhere in the database', async ({
  page,
  request,
}) => {
  const email = uniqueEmail('leaver');
  // Letters that appear nowhere else, so other tests' data can't match.
  const mark = email.slice('leaver-'.length, email.indexOf('@'));
  const phone = `9${Math.random().toString().slice(2, 11)}`;
  await signInWithCode(page, request, email);
  const userId = psql(`select id from auth.users where email = '${email}'`);

  // What Google would have added, and a player, a played public match, a contact and a picture.
  psql(`
    update auth.users set raw_user_meta_data = '{"full_name":"Lee ${mark}"}' where id = '${userId}';
    update auth.identities set identity_data = identity_data || '{"full_name":"Lee ${mark}"}'
      where user_id = '${userId}';
    update public.profiles set display_name = 'Lee ${mark}' where id = '${userId}';
    with t as (
      insert into public.teams (name, owner_id) values ('Leavers', '${userId}'), ('Stayers', '${userId}')
      returning id, name
    ), p as (
      insert into public.players (name, owner_id, profile_id)
      values ('Lee ${mark}', '${userId}', '${userId}') returning id
    ), m as (
      insert into public.matches (home_team_id, away_team_id, playing_conditions, created_by, visibility)
      select h.id, a.id, '{"playersPerSide":2}', '${userId}', 'public'
        from t h, t a where h.name = 'Leavers' and a.name = 'Stayers' returning id, home_team_id
    ), c as (
      insert into public.team_contacts (team_id, name, phone)
      select id, 'Lee ${mark}', '${phone}' from t where name = 'Leavers'
    )
    insert into public.match_players (match_id, team_id, player_id)
      select m.id, m.home_team_id, p.id from m, p;
    insert into public.teams (name, owner_id) values ('Never played', '${userId}');
  `);
  const token = await accessToken(page);
  const headers = { apikey, Authorization: `Bearer ${token}` };
  const unplayed = psql(
    `select id from public.teams where owner_id = '${userId}' and name = 'Never played'`,
  );
  const picture = `teams/${unplayed}/${crypto.randomUUID()}.png`;
  const upload = await request.post(`${api}/storage/v1/object/images/${picture}`, {
    headers: { ...headers, 'Content-Type': 'image/png' },
    data: Buffer.from('not really a picture'),
  });
  expect(upload.ok()).toBe(true);
  expect(tablesWith(email)).toContain('auth.audit_log_entries');
  expect(tablesWith(mark)).toContain('public.players');
  expect(tablesWith(phone)).toBe('public.team_contacts');

  const remove = (data: unknown, h: Record<string, string> = headers) =>
    request.post(`${api}/functions/v1/delete-account`, { headers: h, data });

  // Without the typed word, or without a signed-in person, nothing happens.
  expect((await remove({ keepName: false })).status()).toBe(400);
  const signedOut = await remove(
    { confirm: 'DELETE', keepName: false },
    { apikey, Authorization: `Bearer ${apikey}` },
  );
  expect(signedOut.status()).toBe(401);
  expect(tablesWith(phone)).toBe('public.team_contacts');

  const reply = await remove({ confirm: 'DELETE', keepName: false });
  expect(await reply.json()).toEqual({ ok: true });

  expect(tablesWith(email)).toBe('');
  expect(tablesWith(mark)).toBe('');
  expect(tablesWith(phone)).toBe('');
  expect(tablesWith(picture)).toBe('');

  // The match is still there, with the player nameless; the other phones are signed out.
  expect(
    psql(`select p.name from public.match_players mp join public.players p on p.id = mp.player_id
      join public.matches m on m.id = mp.match_id where m.created_by = '${userId}'`),
  ).toBe('Former player');
  expect((await remove({ confirm: 'DELETE', keepName: false })).status()).toBe(401);

  // The same email makes a new, empty account.
  await page.evaluate(() => localStorage.clear());
  await signInWithCode(page, request, email);
  expect(psql(`select id from auth.users where email = '${email}'`)).not.toBe(userId);
});

test('from the Account page: what goes, what stays, unsent balls first, then goodbye', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const email = uniqueEmail('goodbye');
  await signInWithCode(page, request, email);
  const userId = psql(`select id from auth.users where email = '${email}'`);
  await setUpMatch(page);
  const matchId = page.url().split('/').pop()!;
  // Lalit is the person leaving.
  psql(`update public.players set profile_id = '${userId}'
    where owner_id = '${userId}' and name = 'Lalit'`);
  psql(`insert into public.teams (name, owner_id) values ('Never played', '${userId}')`);

  // A ball that can't reach the server yet.
  await page.route('**/functions/v1/submit-events', (route) => route.abort());
  await page.getByRole('link', { name: 'Start scoring' }).click();
  const pick = (region: string, name: string) =>
    page.getByRole('region', { name: region, exact: true }).getByRole('button', { name }).click();
  await pick('Striker', 'Lalit');
  await pick('Non-striker', 'Lokesh');
  await pick('Opening bowler', 'Tarun');
  await page.getByRole('button', { name: 'Start innings', exact: true }).click();
  await page.getByRole('button', { name: 'Four, 4 runs', exact: true }).click();
  await expect(page.getByText('4/0').first()).toBeVisible();

  await page.goto('/account');
  await page.getByRole('link', { name: 'Delete my account' }).click();
  await expect(page.getByRole('region', { name: 'What is deleted' })).toContainText(
    'Teams: Never played',
  );
  const staying = page.getByRole('region', { name: 'Hand these over first?' });
  await expect(staying.getByRole('link', { name: /Lions/ })).toBeVisible();
  await expect(staying.getByRole('link', { name: /Tigers/ })).toBeVisible();

  const unsent = page.getByRole('region', { name: 'Balls not sent yet' });
  const remove = page.getByRole('button', { name: 'Delete my account for good' });
  await expect(unsent).toBeVisible();
  await expect(remove).toBeDisabled();
  await page.unroute('**/functions/v1/submit-events');
  await unsent.getByRole('button', { name: 'Send now' }).click();
  await expect(unsent).toBeHidden({ timeout: 15_000 });

  await expect(page.getByRole('radio', { name: 'Show “Former player” instead' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Keep “Lalit”' })).not.toBeChecked();
  await remove.click();
  await expect(page.getByRole('alert')).toHaveText('Type DELETE to confirm.');
  await page.getByLabel('Type DELETE to confirm').fill('delete');
  await remove.click();

  await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const open = indexedDB.open('cricoraa');
        await new Promise((done) => (open.onsuccess = done));
        const stores = [...open.result.objectStoreNames];
        const counts = await Promise.all(
          stores.map(
            (name) =>
              new Promise<number>((done) => {
                const count = open.result.transaction(name).objectStore(name).count();
                count.onsuccess = () => done(count.result);
              }),
          ),
        );
        open.result.close();
        return [
          counts.reduce((a, b) => a + b, 0),
          Object.keys(localStorage).filter((key) => key.startsWith('cricoraa.auth')).length,
        ];
      }),
    )
    .toEqual([0, 0]);

  // Signed out for good, and the public match goes on without the name.
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto(`/m/${matchId}`);
  await expect(page.getByText('Former player').first()).toBeVisible();
  await expect(page.getByText('Lalit')).toHaveCount(0);
});
