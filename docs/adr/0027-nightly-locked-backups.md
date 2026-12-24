# 0027. A nightly locked copy of production, then Supabase's paid backups too

- Status: accepted
- Date: 2026-12-24

## Context

Production runs on Supabase's free plan, which has no backups we can restore. The admin panel plan ([admin-panel.md](../plans/admin-panel.md#gaps-found-while-planning)) chose the paid plan with daily backups before the first real tournament, and advised against exports made by GitHub Actions, because they would put real people's data next to the code. Until then the restore runbook asked for a weekly export by hand, which nobody had made.

Friends already use production, and the first real tournament is some weeks away. A copy is needed now, and the paid plan's backups have two gaps: they don't include the pictures in Storage, and they live in the same Supabase account as the database.

## Decision

- **Now: a nightly GitHub Action copies production** (`.github/workflows/backup.yml`):
  - the database's roles, schema and data, accounts included
  - the pictures in the `images` bucket
  - the row counts at copy time, for checking a restore
- **The copy is locked before it leaves the machine** with [age](https://age-encryption.org), using a key whose private half only the owner holds, in a password manager. This answers the earlier objection: the file kept next to the code can't be read without that key. Nothing unlocked is uploaded or left behind.
- **Kept for 30 days** as a run artifact. The repository is public, so anyone signed in to GitHub could download the locked file; without the key it is useless. If the key leaks, make a new one and delete the old artifacts.
- **Its own environment, `backup`,** holds the database address (the session pooler, IPv4). It has no reviewers, unlike `production`, so the nightly run doesn't wait for an approval. A failed night is emailed like any failed workflow, and the run fails if the copy has no accounts or no balls.
- **One practised restore,** into a separate local Supabase, never production, following [the runbook](../runbooks/database-restore.md). Then every few months.
- **Before the first real tournament: the paid Supabase plan as well,** for its daily backups and one-click restore. The nightly copy stays, as the copy outside Supabase and the only one with the pictures.

## Consequences

- Up to a day of balls can be lost. Scorers' phones keep unsent balls until they sync, which narrows the gap.
- A restore takes 15–30 minutes by following the runbook, until the paid plan adds its dashboard restore.
- The owner must keep the private key safe: without it no copy can be opened.
- Accounts deleted after a copy are still in it: the runbook erases them again after a restore ([ADR 0023](0023-delete-my-account.md)).
