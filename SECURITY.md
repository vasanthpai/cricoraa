# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's **Report a vulnerability** button on the Security tab of this repository (private vulnerability reporting). You'll get a reply within 7 days.

## Scope

Of most interest: anything that lets a user read or change data they shouldn't (Row Level Security bypasses, scorer-lock bypasses), tamper with match events, or expose personal data.

## Practices

- Row Level Security on every table; scoring writes only through a validating edge function.
- Secrets live in GitHub Environments and Supabase, never in the repository.
- Dependabot keeps dependencies current; CI runs on every pull request.
