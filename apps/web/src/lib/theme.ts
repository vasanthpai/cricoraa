import {
  applyTheme,
  isThemeId,
  sunlightLook,
  THEME_INFO,
  type ColorMode,
  type ThemeId,
} from '@cricoraa/themes';
import { useEffect, useSyncExternalStore } from 'react';
import { chooseLook, MODE_KEY, THEME_KEY } from './early-look';
import { readFlags, THEME_MODES, type ThemeFlags } from './theme-flags';

/**
 * Which look the app uses (ADR 0014, ADR 0025). Build flags (theme-flags.ts) pick the default
 * theme and whether people may choose one; a `?theme=` link previews any theme and `?mode=` a
 * mode. A theme with light and dark follows the phone unless the person picks one. After
 * Sentry/PostHog (#23) the flags can become remote feature flags.
 */
export { readFlags, THEME_MODES, type ThemeFlags };

export function chooseTheme({
  search,
  saved,
  flags,
}: {
  search: string;
  saved: string | null;
  flags: ThemeFlags;
}): ThemeId {
  const { theme } = chooseLook({
    search,
    savedTheme: saved,
    savedMode: null,
    prefersDark: false,
    defaultTheme: flags.defaultTheme,
    picker: flags.picker,
    modes: THEME_MODES,
  });
  return isThemeId(theme) ? theme : flags.defaultTheme;
}

export const themeFlags = readFlags(import.meta.env);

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

const DARK_QUERY = '(prefers-color-scheme: dark)';
const prefersDark = () => typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches;

// A preview link lasts for the visit, not just the first page: remembered at start-up.
let linkSearch = '';
export function rememberLinkTheme(search: string) {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of ['theme', 'mode']) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  linkSearch = kept.toString();
}

function appLook(): { theme: ThemeId; mode: ColorMode } {
  const look = chooseLook({
    search: linkSearch,
    savedTheme: storage.get(THEME_KEY),
    savedMode: storage.get(MODE_KEY),
    prefersDark: prefersDark(),
    defaultTheme: themeFlags.defaultTheme,
    picker: themeFlags.picker,
    modes: THEME_MODES,
  });
  const theme = isThemeId(look.theme) ? look.theme : themeFlags.defaultTheme;
  return { theme, mode: look.mode === 'dark' ? 'dark' : 'light' };
}

/** The theme for every screen except the scorer in sunlight. */
export const appTheme = (): ThemeId => appLook().theme;
/** The mode the app's theme shows: the person's choice, or the phone's setting. */
export const appMode = (): ColorMode => appLook().mode;

/** Show the app's own look (theme and mode) on the page. */
export function applyAppLook(root: HTMLElement = document.documentElement) {
  applyTheme(root, appTheme(), appMode());
}

export function setAppTheme(theme: ThemeId) {
  storage.set(THEME_KEY, theme);
  applyAppLook();
  notify();
}

export function useAppTheme(): ThemeId {
  return useSyncExternalStore(subscribe, appTheme);
}

export function useAppMode(): ColorMode {
  return useSyncExternalStore(subscribe, appMode);
}

/** Light, dark, or whatever the phone is set to (the default). */
export type ModeChoice = ColorMode | 'system';

export function modeChoice(): ModeChoice {
  const saved = storage.get(MODE_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function setModeChoice(choice: ModeChoice) {
  storage.set(MODE_KEY, choice);
  applyAppLook();
  notify();
}

export function useModeChoice(): ModeChoice {
  return useSyncExternalStore(subscribe, modeChoice);
}

/** Whether the app's theme has both modes, so a light/dark switch makes sense. */
export const hasBothModes = (theme: ThemeId) => THEME_INFO[theme].modes.length > 1;

/** Follow the phone when it switches between light and dark (at sunset, say). */
export function watchPhoneMode() {
  if (typeof matchMedia !== 'function') return;
  matchMedia(DARK_QUERY).addEventListener('change', () => {
    applyAppLook();
    notify();
  });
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
 * sunlight theme), and the theme's dark mode when it is off, for floodlit matches; the app's
 * own look again on leaving.
 */
export function useScorerTheme() {
  const on = useSunlight();
  const theme = useAppTheme();
  const mode = useAppMode();
  useEffect(() => {
    const root = document.documentElement;
    const look = on ? sunlightLook(theme) : { theme, mode: 'dark' as const };
    applyTheme(root, look.theme, look.mode);
    return () => applyAppLook(root);
  }, [on, theme, mode]);
}
