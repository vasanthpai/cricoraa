# 0021. Platform admins are added by hand, see counts, and fix matches only when asked

- Status: accepted
- Date: 2026-12-18

## Context

v0.2 is the first public release. We need to see that the app works, help a stuck scorer and take down a page that shouldn't be public. Until now that meant Supabase Studio, which can change anything and records nothing. The [plan](../plans/admin-panel.md) was approved on 2026-12-18 with its recommended answers.

## Decision

- **`platform_admins` holds the admins.** Rows are added in the Supabase SQL editor, never by the app: the table has no policies, and clients have no privileges on it. Organizer and captain rights give nothing here.
- **The database decides, not the menu.** Every admin function is security definer and checks `is_platform_admin()` first. Existing tables get no extra read policies, so a mistake in the admin panel can't open data to other users.
- **Figures are counts.** No list of users, emails or phone numbers. Private matches show technical details only.
- **A fix is a new event, made only when asked.** The organizer or scorer taps "Get help", which opens the match to support for 24 hours. The admin gives a reason, then scores like any scorer (same lock, engine checks and log; usually one `correction`), and everyone who can see the match sees that support corrected it, when and why.
- **Presets stay in code** and cities aren't recorded yet, although #75 asked for both.

## Consequences

- Nobody can be made an admin by a bug in the app or a stolen organizer account. Adding one needs access to Supabase.
- The admin's Google account becomes valuable: it needs 2-step verification.
- If an organizer can't be reached, a wrong score waits. That is the price of teams trusting results.
- One role for now. An editor for the blog or a support helper needs a `role` column.
- The overview counts rows when opened. If that becomes slow, a daily summary table comes next.
