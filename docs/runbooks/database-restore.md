# Runbook: restore database data

Last resort. Prefer a forward-fix migration or rebuilding derived data.

## Rebuild derived data (most cases)

`match_snapshots` and statistics are derived from `match_events`. Instead of restoring, open each affected match in **Admin → Matches** and tap **Check the score**, then **Rebuild the score**. **System health** lists the matches whose score is behind their balls.

## The copies we have

- **Nightly locked copy** ([ADR 0027](../adr/0027-nightly-locked-backups.md)): the **Backup** workflow copies production at 02:30 India time, with the pictures, locked with the owner's age key. Each run keeps one file for 30 days: GitHub → Actions → Backup → a run → Artifacts → `cricoraa-production-<date>`.
- **Supabase's daily backups,** once production is on the paid plan (before the first real tournament): Database → Backups in the dashboard. Restoring one replaces the whole database: announce downtime first. They don't include the pictures; the nightly copy does.

## Open a nightly copy

You need the private key and [age](https://age-encryption.org) 1.4 or later (`winget install FiloSottile.age` on Windows). The key is post-quantum: its secret line starts `AGE-SECRET-KEY-PQ-1`. The `age1pq1…` line is only the public half, which can lock but not open. Put the key from your password manager in a file for the restore and delete the file straight after. Work in a folder outside the repo, and delete it when done: the opened copy is real people's data.

The artifact downloads with `gh run download <run id> -R vasanthpai/cricoraa -D <folder>`, or from the run's page.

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

   In `supabase/config.jsonc` (older versions of the tool write `config.toml`) set `"project_id": "cricoraa-restore"`, add 100 to every port (`54421`, `54422`, …, and `8083` → `8183`) and set `"major_version": 17`. Then start only what the restore needs: `supabase start -x studio,imgproxy,vector,logflare,edge-runtime,realtime,inbucket`.

2. Load the copy into it, as `supabase_admin`: `postgres` may not write some storage tables. It's one transaction, so a failure leaves nothing half-loaded. In Git Bash, turn off its path rewriting first:

   ```bash
   export MSYS_NO_PATHCONV=1
   for f in roles schema data; do docker cp $f.sql supabase_db_cricoraa-restore:/tmp/$f.sql; done
   docker exec supabase_db_cricoraa-restore psql -U supabase_admin -d postgres \
     --single-transaction -v ON_ERROR_STOP=1 \
     -f /tmp/roles.sql -f /tmp/schema.sql \
     -c 'SET session_replication_role = replica' \
     -f /tmp/data.sql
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

   Leave out tables that `counts.json` doesn't list: production may be a release behind. And `find images -type f | wc -l` gives the same number of pictures.

4. Check a few matches really came back: replay their `match_events` with the engine (`replay(parsePlayingConditions(playing_conditions), events)`) and compare each innings' runs, wickets and legal balls with `match_snapshots.state`.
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

- **2026-12-24**, copy of the same day (production on v0.1): 1 account, 1 match, 12 balls, 2 teams, 22 players, no pictures. Every count matched, and the match's 12 balls replayed with the engine to its saved score. Learned: load as `supabase_admin`; the tool now writes `config.jsonc`; Git Bash rewrites `/tmp` paths; and the first key was nearly lost, because only its public half had been saved. Prove the saved key opens a copy before deleting the key file.
