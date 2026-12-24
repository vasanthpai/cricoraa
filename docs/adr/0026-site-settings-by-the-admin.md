# 0026. The admin chooses the theme and the home page for everyone

- Status: accepted
- Date: 2026-12-24

## Context

Two new home pages for signed-out visitors are being built from the mockups on the design canvas: "Score it. Share it. Settle it." (a tour of the app on a phone) and "Run the whole tournament" (for organizers). The product owner wants to switch between them without a new release, to see which one works.

The theme is chosen by build flags today ([ADR 0014](0014-three-themes-behind-flags.md)): `VITE_DEFAULT_THEME` sets it for everyone, and `VITE_THEME_PICKER` can show a theme picker in Account. Changing either needs a new build. The product owner wants the theme to be the admin's choice too, with people choosing only light or dark ([ADR 0025](0025-broadcast-theme-light-and-dark.md)).

PostHog feature flags could do this too. They would be changed on PostHog's website instead of in our admin panel, and add another service between the page and its look.

## Decision

- **A `site_settings` table with one row** holds the choices the admin makes for everyone: `theme` and `home_layout` (`tour` or `organizer`). Anyone may read it, signed in or not; it shows no admin's name. Only a platform admin changes it, through `admin_set_site_settings`, never by writing to the table.
- **A Site tab in the admin panel** changes both, with a link to preview a theme first.
- **The phone keeps the last settings it heard.** The app asks for them when it starts and when the person comes back after a minute or more. The early-look script reads the saved theme before the first paint, so a returning visitor never sees a flash. A first-ever visit uses the build's default (`VITE_DEFAULT_THEME`) until the answer arrives.
- **People choose only light or dark.** The theme picker in Account and the `VITE_THEME_PICKER` flag are removed. `?theme=` and `?mode=` links still preview any look, for the admin and for tests.
- **Unknown names fall back.** If the settings name a theme or a home page this version of the app doesn't have, it uses its own default.

## Consequences

- The admin can change the site's look in a few seconds, and back again.
- Someone who had chosen a theme with the old picker (only possible on staging) gets the admin's theme instead.
- Each new theme or home page needs a migration that widens the table's checks, after the app knows it.
- More site-wide choices can be added as columns to the same row later.
