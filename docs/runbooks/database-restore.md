# Runbook: restore database data

Last resort. Prefer a forward-fix migration or rebuilding derived data.

## Rebuild derived data (most cases)

`match_snapshots` and statistics are derived from `match_events`. Instead of restoring, open each affected match in **Admin → Matches** and tap **Check the score**, then **Rebuild the score**. **System health** lists the matches whose score is behind their balls.

## Restore from backup

- **Free plan:** no automatic point-in-time recovery. Keep weekly manual exports of production during the beta:
  `supabase db dump --linked -f backups/prod-YYYY-MM-DD.sql` (store outside the repo).
- **Pro plan:** daily backups in the dashboard (Database → Backups). Restoring replaces the whole database: announce downtime first.

After any restore, replay all matches changed since the backup from client outboxes if available, and record the incident.

**Delete erased accounts again.** A backup still has the accounts that were deleted after it was made ([ADR 0023](../adr/0023-delete-my-account.md)). Before restoring, note their IDs, which say nothing about the person:

`select id from auth.users where deleted_at > '<time of the backup>';`

After restoring, for each ID run `select erase_account('<id>', false);` in the SQL editor and delete the user with **soft delete** (Authentication → Users, or `auth.admin.deleteUser(id, true)`). Then run `select clear_erased_sign_ins();` once.
