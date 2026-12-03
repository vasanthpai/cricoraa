# 0005. Ship a PWA first; wrap it with Capacitor for app stores later

- Status: accepted
- Date: 2026-12-03

## Context

Most users are on Android phones. The developer knows React for the web, not native mobile.

## Decision

Build a React PWA (installable, offline via service worker and IndexedDB). After v0.2, wrap it with Capacitor for the Play Store, then iOS. Consider a React Native (Expo) scorer only if performance requires it; engine and schema packages are reused either way.

## Consequences

One codebase for web and mobile; no native skills needed to start. WebView performance and native feel must be watched on low-end phones.
