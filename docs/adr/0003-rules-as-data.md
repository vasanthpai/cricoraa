# 0003. Treat every cricket rule as versioned data (Playing Conditions)

- Status: accepted
- Date: 2026-12-03

## Context

Local cricket varies widely: overs, players per side, wide values, re-bowl rules, compulsory retirement, last man standing, box-cricket walls. Hard-coding any of it blocks the main market.

## Decision

A Zod-validated `PlayingConditions` object holds every rule. Presets live in a catalogue; tournaments pick and override; each match snapshots its conditions at the toss. The engine reads rules only from this object. New kinds of rules are added as rule modules with their own settings and tests.

## Consequences

Organizers configure formats without code changes; past matches never change when defaults change. Every new rule needs schema, engine, tests and docs together (the `add-rule-module` skill).
