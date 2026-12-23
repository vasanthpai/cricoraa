import {
  DEFAULT_THEME,
  isThemeId,
  THEME_INFO,
  THEMES,
  type ColorMode,
  type ThemeId,
} from '@cricoraa/themes';

/**
 * The build flags for the look (ADR 0014): the default theme and whether people may choose one.
 * Kept apart from theme.ts so vite.config.ts can read them too, for the early-look script.
 */
export type ThemeFlags = { defaultTheme: ThemeId; picker: boolean };

export function readFlags(env: Record<string, string | boolean | undefined>): ThemeFlags {
  const wanted = env.VITE_DEFAULT_THEME;
  return {
    defaultTheme: isThemeId(wanted) ? wanted : DEFAULT_THEME,
    picker: env.VITE_THEME_PICKER === 'on',
  };
}

/** Each theme's modes, in the shape chooseLook needs. */
export const THEME_MODES: Record<string, readonly ColorMode[]> = Object.fromEntries(
  THEMES.map((theme) => [theme, THEME_INFO[theme].modes]),
);
