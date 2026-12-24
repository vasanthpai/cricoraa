# Runbook: restore database data

Last resort. Prefer a forward-fix migration or rebuilding derived data.

## Rebuild derived data (most cases)

`match_snapshots` and statistics are derived from `match_events`. Instead of restoring, open each affected match in **Admin → Matches** and tap **Check the score**, then **Rebuild the score**. **System health** lists the matches whose score is behind their balls.

## The copies we have

- **Nightly locked copy** ([ADR 0027](../adr/0027-nightly-locked-backups.md)): the **Backup** workflow copies production at 02:30 India time, with the pictures, locked with the owner's age key. Each run keeps one file for 30 days: GitHub → Actions → Backup → a run → Artifacts → `cricoraa-production-<date>`.
- **Supabase's daily backups,** once production is on the paid plan (before the first real tournament): Database → Backups in the dashboard. Restoring one replaces the whole database: announce downtime first. They don't include the pictures; the nightly copy does.

## Open a nightly copy

You need the private key (`cricoraa-backup-key.txt`, in your password manager) and [age](https://age-encryption.org) (`winget install FiloSottile.age` on Windows). Work in a folder outside the repo, and delete it when done: the opened copy is real people's data.

```bash
# The artifact downloads as a zip holding one .age file.
unzip cricoraa-production-<date>.zip
age -d -i cricoraa-backup-key.txt cricoraa-production-<date>.tar.gz.age | tar -xzf -
```

Inside: `roles.sql`, `schema.sql`, `data.sql`, `counts.json` (the row counts when it was made) and `images/` (the pictures, in their bucket paths).

## Practise a restore (once, then every few months)

Into a **second, separate local Supabase**, never production and never your everyday local database.

1. Make a throwaway project next to (not inside) the repo, with other ports:

   ```bash
   mkdir restore-practice && cd restore-practice
   supabase init
   ```

   In `supabase/config.toml` set `project_id = "cricoraa-restore"`, add 100 to every port (`54421`, `54422`, …) and set `major_version = 17` under `[db]`. Then `supabase start`.

2. Load the copy into it:

   ```bash
   psql "postgresql://postgres:postgres@127.0.0.1:54422/postgres" \
     --single-transaction -v ON_ERROR_STOP=1 \
     -f roles.sql -f schema.sql \
     -c 'SET session_replication_role = replica' \
     -f data.sql
   ```

3. Check it against `counts.json`: each number must match.

   ```sql
   select (select count(*) from auth.users) as accounts,
          (select count(*) from public.matches) as matches,
          (select count(*) from public.match_events) as balls,
          (select count(*) from public.tournaments) as tournaments,
          (select count(*) from public.teams) as teams,
          (select count(*) from public.players) as players,
          (select count(*) from public.posts) as posts,
          (select count(*) from storage.objects where bucket_id = 'images') as pictures;
   ```

   And `find images -type f | wc -l` gives the same number of pictures.

4. Check a few matches really came back: pick three finished matches and compare `match_snapshots.state` totals with the production scorecards.
5. Stop and delete it: `supabase stop --no-backup`, then delete the `restore-practice` folder and the opened copy.
6. Write the date and anything that went wrong at the end of this page.

## A real restore into production

Decide with a second person first; it replaces live data.

- **On the paid plan:** restore Supabase's backup from the dashboard. Then put back the pictures added since, if any were lost.
- **From a nightly copy:** load it into a new Supabase project, as in the practice, then point the app at it: `SUPABASE_PROJECT_REF`, the URL and the anon key in the `production` environment, and run the Release workflow. Upload `images/` to its `images` bucket with the same paths.

After any restore, replay all matches changed since the backup from client outboxes if available, and record the incident.

**Delete erased accounts again.** A backup still has the accounts that were deleted after it was made ([ADR 0023](../adr/0023-delete-my-account.md)). Before restoring, note their IDs, which say nothing about the person:

`select id from auth.users where deleted_at > '<time of the backup>';`

After restoring, for each ID run `select erase_account('<id>', false);` in the SQL editor and delete the user with **soft delete** (Authentication → Users, or `auth.admin.deleteUser(id, true)`). Then run `select clear_erased_sign_ins();` once.

## Practised restores

None yet.
