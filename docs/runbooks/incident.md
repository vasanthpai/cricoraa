# Runbook: incident response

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
