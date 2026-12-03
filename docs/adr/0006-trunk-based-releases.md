# 0006. Trunk-based development with automated releases

- Status: accepted
- Date: 2026-12-03

## Context

A solo developer needs a release process that is safe, repeatable and looks like a real product team's, without overhead.

## Decision

Short-lived branches into `main` via squash-merged PRs with Conventional Commit titles. Every merge deploys to staging. release-please maintains a release PR with version bump and changelog; merging it tags a release that deploys to production after manual approval in a GitHub Environment.

## Consequences

`main` must always be deployable; migrations must be backward compatible. Changelog quality depends on PR titles.
