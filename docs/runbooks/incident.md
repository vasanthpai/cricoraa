# Runbook: incident response

## An email says "Uptime" failed

Open the run: its error line names what didn't answer. Then open the site yourself.

- **The site:** see Cloudflare's status page and the last deploy ([rollback.md](rollback.md)).
- **The database** or **Scoring:** see the Supabase dashboard. A paused project shows a Restore button (the free plan pauses after a quiet week). Balls stay safe on the scorers' phones.
- Everything works again: a short outage. Note the time, nothing more to do.

## During

1. Confirm the impact: what's broken, for whom, since when (Sentry, PostHog, user messages).
2. Tell affected organizers on WhatsApp what's happening and when you'll update them. During a live match, tell scorers to keep scoring: events are safe in the offline outbox.
3. Mitigate first ([rollback.md](rollback.md)), then diagnose.

## After: write-up template

Save as `docs/incidents/YYYY-MM-DD-short-title.md`.

```
# <Title>
- Date and duration:
- Impact: (matches affected, users, data)
- Detection: (how we found out)
- Root cause:
- What went well / what went badly:
- Actions: (each with an issue link — at least one test that would have caught it)
```
