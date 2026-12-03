---
name: new-migration
description: Create a safe Supabase database migration with Row Level Security, seed updates and docs. Use for any table, column, policy or function change.
---

# New database migration

1. Create the file: `supabase migration new <snake_case_description>`.
2. Write backward-compatible SQL: add tables/columns (nullable or with defaults) now; drop or
   rename only in a later release after the app stops using them.
3. Every new table: `alter table … enable row level security;` plus explicit policies in the same
   file. Default to least privilege; client writes to scoring data are never allowed.
4. Add indexes for foreign keys and the queries the feature runs.
5. Update `supabase/seed.sql` if the feature needs local demo data.
6. Apply locally: `pnpm db:reset`, then `pnpm db:types` to regenerate TypeScript types.
7. Update docs/data-model.md (table, key columns, policies, release).
8. Commit: `feat(db): <description>`. Never edit a migration that has been merged.
