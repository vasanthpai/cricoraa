import {
  DEFAULT_THEME,
  isThemeId,
  THEME_INFO,
  THEMES,
  type ColorMode,
  type ThemeId,
} from '@cricoraa/themes';

/**
 * The build flag for the look (ADR 0014): the theme used until the admin's choice in the site
 * settings reaches the phone (ADR 0026). Kept apart from theme.ts so vite.config.ts can read it
 * too, for the early-look script.
 */
export type ThemeFlags = { defaultTheme: ThemeId };

export function readFlags(env: Record<string, string | boolean | undefined>): ThemeFlags {
  const wanted = env.VITE_DEFAULT_THEME;
  return {
    defaultTheme: isThemeId(wanted) ? wanted : DEFAULT_THEME,
  };
}

/** Each theme's modes, in the shape chooseLook needs. */
export const THEME_MODES: Record<string, readonly ColorMode[]> = Object.fromEntries(
  THEMES.map((theme) => [theme, THEME_INFO[theme].modes]),
);
