import { THEME_INFO, THEMES, type ThemeId } from '@cricoraa/themes';
import { useState } from 'react';
import { useSiteSettings, type HomeLayout, type SiteSettings } from '../../lib/site-settings';
import { themeFlags } from '../../lib/theme';
import { Choice } from '../matches/setup-steps';
import { FormError, PrimaryButton } from '../teams/fields';
import { useSaveSiteSettings } from './api';
import { agoText } from './health';

const LAYOUTS: { value: HomeLayout; name: string; hint: string }[] = [
  {
    value: 'tour',
    name: 'Score it. Share it. Settle it.',
    hint: 'A tour of the app on a phone: scoring, the live link, the table, player stats',
  },
  {
    value: 'organizer',
    name: 'Run the whole tournament',
    hint: 'For organizers: a tournament page and the organizer’s whole job, today and with us',
  },
];

const modesText = (theme: ThemeId) =>
  THEME_INFO[theme].modes.length > 1
    ? 'People choose light or dark'
    : `${THEME_INFO[theme].modes[0] === 'dark' ? 'Dark' : 'Light'} only`;

/** The site's look for everyone (ADR 0026): the theme and the signed-out home page. */
export function SiteTab() {
  const settings = useSiteSettings();
  if (settings.isPending) return <p className="text-ink-muted">Loading…</p>;
  if (!settings.data) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the site settings. Check your connection.
      </p>
    );
  }
  return <SiteForm saved={settings.data} now={settings.dataUpdatedAt} />;
}

function SiteForm({ saved, now }: { saved: SiteSettings; now: number }) {
  const save = useSaveSiteSettings();
  const [theme, setTheme] = useState<ThemeId>(saved.theme ?? themeFlags.defaultTheme);
  const [homeLayout, setHomeLayout] = useState<HomeLayout>(saved.homeLayout);
  const changed =
    theme !== (saved.theme ?? themeFlags.defaultTheme) || homeLayout !== saved.homeLayout;

  return (
    <form
      className="flex flex-col gap-6 lg:max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ theme, homeLayout });
      }}
    >
      <p className="text-ink-muted">
        These apply to everyone, signed in or not. People see a change the next time they open
        Cricoraa, or come back to it after a minute.
      </p>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-bold">Theme</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {THEMES.map((id) => (
            <Choice
              key={id}
              name="site-theme"
              checked={theme === id}
              onChange={() => setTheme(id)}
              hint={`${THEME_INFO[id].description} · ${modesText(id)}`}
            >
              {THEME_INFO[id].name}
            </Choice>
          ))}
        </div>
        <a
          href={`/?theme=${theme}`}
          target="_blank"
          rel="noreferrer"
          className="text-brand self-start text-sm font-semibold"
        >
          Preview {THEME_INFO[theme].name} in a new tab
        </a>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-bold">Home page for visitors</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {LAYOUTS.map((layout) => (
            <Choice
              key={layout.value}
              name="home-layout"
              checked={homeLayout === layout.value}
              onChange={() => setHomeLayout(layout.value)}
              hint={layout.hint}
            >
              {layout.name}
            </Choice>
          ))}
        </div>
        <a
          href={`/?home=${homeLayout}`}
          target="_blank"
          rel="noreferrer"
          className="text-brand self-start text-sm font-semibold"
        >
          Preview this home page in a new tab
        </a>
        <p className="text-ink-muted text-sm">
          The phone tour is still being built: until it’s ready, visitors who get it see the first
          home page. The preview shows the page for visitors only when you open it signed out, for
          example in a private window.
        </p>
      </fieldset>

      {save.isError && <FormError message="Couldn’t save. Check your connection and try again." />}
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" disabled={!changed || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save for everyone'}
        </PrimaryButton>
        <p role="status" className="text-ink-muted text-sm">
          {save.isSuccess && !changed
            ? 'Saved. Everyone gets it on their next visit.'
            : saved.updatedAt
              ? `Last changed ${agoText(saved.updatedAt, now)}`
              : ''}
        </p>
      </div>
    </form>
  );
}
