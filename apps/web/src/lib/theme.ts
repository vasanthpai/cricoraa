import { applyTheme, DEFAULT_THEME, isThemeId, sunlightLook, type ThemeId } from '@cricoraa/themes';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Which look the app uses (ADR 0014, ADR 0025). Build flags pick the default and whether people may
 * choose; a `?theme=` link previews any theme. After Sentry/PostHog (#23) these can become
 * remote feature flags.
 */
export type ThemeFlags = { defaultTheme: ThemeId; picker: boolean };

export function readFlags(env: Record<string, string | boolean | undefined>): ThemeFlags {
  const wanted = env.VITE_DEFAULT_THEME;
  return {
    defaultTheme: isThemeId(wanted) ? wanted : DEFAULT_THEME,
    picker: env.VITE_THEME_PICKER === 'on',
  };
}

export function chooseTheme({
  search,
  saved,
  flags,
}: {
  search: string;
  saved: string | null;
  flags: ThemeFlags;
}): ThemeId {
  const fromLink = new URLSearchParams(search).get('theme');
  if (isThemeId(fromLink)) return fromLink;
  if (flags.picker && isThemeId(saved)) return saved;
  return flags.defaultTheme;
}

export const themeFlags = readFlags(import.meta.env);

const THEME_KEY = 'cricoraa:theme';
const SUNLIGHT_KEY = 'cricoraa:sunlight';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const storage = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
  },
};

// A preview link lasts for the visit, not just the first page: remembered at start-up.
let linkTheme: string | null = null;
export function rememberLinkTheme(search: string) {
  linkTheme = new URLSearchParams(search).get('theme');
}

/** The theme for every screen except the scorer in sunlight. */
export function appTheme(): ThemeId {
  return chooseTheme({
    search: isThemeId(linkTheme) ? `?theme=${linkTheme}` : '',
    saved: storage.get(THEME_KEY),
    flags: themeFlags,
  });
}

export function setAppTheme(theme: ThemeId) {
  storage.set(THEME_KEY, theme);
  applyTheme(document.documentElement, appTheme());
  notify();
}

export function useAppTheme(): ThemeId {
  return useSyncExternalStore(subscribe, appTheme);
}

/** Sunlight mode: on by default, because dark screens wash out in the sun. */
export const sunlight = () => storage.get(SUNLIGHT_KEY) !== 'off';

export function setSunlight(on: boolean) {
  storage.set(SUNLIGHT_KEY, on ? 'on' : 'off');
  notify();
}

export function useSunlight(): boolean {
  return useSyncExternalStore(subscribe, sunlight);
}

/**
 * On the scoring screen: a light look when sunlight is on (the theme's own light mode, or the
 * sunlight theme); the app's theme again on leaving.
 */
export function useScorerTheme() {
  const on = useSunlight();
  useEffect(() => {
    const root = document.documentElement;
    if (on) {
      const look = sunlightLook(appTheme());
      applyTheme(root, look.theme, look.mode);
    } else {
      applyTheme(root, appTheme());
    }
    return () => applyTheme(root, appTheme());
  }, [on]);
}
