---
name: add-rule-module
description: Add a new cricket rule or rule option (e.g. super over, bowl-out, boundary-count tie-break, custom run zones) to the schema and engine with full tests and docs.
---

# Add a rule module

1. **Define the rule precisely.** Write down: the setting name, its type and default, what changes
   in scoring, which result types it affects, and 3–10 concrete examples with expected outcomes.
   Confirm with the user if the rule varies between local tournaments.
2. **Schema.** Add the setting to `PlayingConditionsSchema` in `packages/schema` with a safe
   default so existing matches are unaffected. If the shape changes incompatibly, bump
   `schemaVersion` and add a migration function.
3. **Tests first.** Add a `describe` block in `packages/engine/test` for the rule: every example
   from step 1, plus interactions with extras, wickets, end of over and innings end.
4. **Engine.** Implement in `packages/engine/src`. Keep the rule's logic in its own function or
   file; read the setting only from `state.conditions`.
5. **Presets.** Update any preset in `packages/schema/src/presets.ts` that should use the rule,
   and mirror the change in `supabase/seed.sql` (the seed-sync test will fail otherwise).
6. **Docs.** Move the rule from "Planned" to "Supported" in docs/rules-engine.md with a one-line
   description and the setting name.
7. **Check.** `pnpm check`. Then commit: `feat(engine): add <rule> rule module`.
