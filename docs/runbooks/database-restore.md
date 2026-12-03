# Runbook: restore database data

Last resort. Prefer a forward-fix migration or rebuilding derived data.

## Rebuild derived data (most cases)

`match_snapshots` and statistics are derived from `match_events`. Re-run the replay for affected matches (an admin script arrives in v0.2) instead of restoring.

## Restore from backup

- **Free plan:** no automatic point-in-time recovery. Keep weekly manual exports of production during the beta:
  `supabase db dump --linked -f backups/prod-YYYY-MM-DD.sql` (store outside the repo).
- **Pro plan:** daily backups in the dashboard (Database → Backups). Restoring replaces the whole database: announce downtime first.

After any restore, replay all matches changed since the backup from client outboxes if available, and record the incident.
