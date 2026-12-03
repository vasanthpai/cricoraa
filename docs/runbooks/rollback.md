# Runbook: roll back a bad release

Use when a production release breaks scoring, sign-in or public pages.

1. **Stop the bleeding (2 minutes).** Cloudflare dashboard → Pages → `cricoraa` → Deployments → previous production deployment → _Rollback_. The previous web app is live instantly.
2. **Edge functions.** If the function changed in this release:
   ```bash
   git checkout <previous-tag>
   pnpm install && pnpm build:functions
   supabase functions deploy --project-ref <prod-ref>
   git checkout main
   ```
3. **Database.** Migrations are backward compatible, so the previous app works on the new schema. Do not roll back migrations. If data was damaged, see [database-restore.md](database-restore.md).
4. **Fix forward.** Open a `fix/` PR with a test that reproduces the problem, merge it and release.
5. **Write it up** in [incident.md](incident.md) format within 48 hours.
