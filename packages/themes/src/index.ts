export const THEMES = ['classic', 'stadium-night'] as const;
export type ThemeId = (typeof THEMES)[number];
export type ColorMode = 'light' | 'dark';

/** Token names every theme must define (kept in sync with tokens.css by a test). */
export const TOKEN_NAMES = [
  'bg',
  'surface',
  'surface-muted',
  'line',
  'ink',
  'ink-muted',
  'brand',
  'brand-ink',
  'score',
  'boundary',
  'wicket',
  'extra',
] as const;

/** Apply a theme to a root element (usually document.documentElement). */
export function applyTheme(
  root: { setAttribute(name: string, value: string): void },
  theme: ThemeId,
  mode: ColorMode,
): void {
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-mode', mode);
}
