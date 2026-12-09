/** The three looks (ADR 0014). Floodlight is the default; the others are picked by flag or URL. */
export const THEMES = ['floodlight', 'clubhouse', 'matchday'] as const;
export type ThemeId = (typeof THEMES)[number];
export type ColorMode = 'light' | 'dark';

export const DEFAULT_THEME: ThemeId = 'floodlight';
/** The light theme the scorer gets in sunlight (dark screens wash out outdoors). */
export const SUNLIGHT_THEME: ThemeId = 'clubhouse';

export const THEME_INFO: Record<ThemeId, { name: string; mode: ColorMode; description: string }> = {
  floodlight: { name: 'Floodlight', mode: 'dark', description: 'Dark, like a night match' },
  clubhouse: { name: 'Clubhouse', mode: 'light', description: 'Classic scorebook' },
  matchday: { name: 'Matchday', mode: 'light', description: 'Bold and bright' },
};

export const isThemeId = (value: unknown): value is ThemeId =>
  typeof value === 'string' && (THEMES as readonly string[]).includes(value);

/** Colour tokens every theme must define (kept in sync with tokens.css by a test). */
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
  'fielder',
  'bowler',
  'hero',
  'hero-ink',
  'hero-muted',
  'hero-score',
  'tab-on',
  'tab-on-ink',
  'tab-on-line',
] as const;

/** Shape and type tokens every theme must define. */
export const STYLE_TOKEN_NAMES = [
  'radius-card',
  'radius-button',
  'radius-tab',
  'font-sans',
  'font-score',
  'heading-case',
  'heading-tracking',
] as const;

/**
 * Text on background pairs that must stay readable (WCAG AA: 4.5:1, or 3:1 for large score
 * text). A transparent background means the text sits on the surface.
 */
export const CONTRAST_PAIRS: { text: string; on: string; min: number }[] = [
  { text: 'ink', on: 'bg', min: 4.5 },
  { text: 'ink', on: 'surface', min: 4.5 },
  { text: 'ink', on: 'surface-muted', min: 4.5 },
  { text: 'ink-muted', on: 'bg', min: 4.5 },
  { text: 'ink-muted', on: 'surface', min: 4.5 },
  { text: 'ink-muted', on: 'surface-muted', min: 4.5 },
  { text: 'brand-ink', on: 'brand', min: 4.5 },
  { text: 'brand', on: 'surface', min: 3 },
  { text: 'score', on: 'surface', min: 3 },
  { text: 'boundary', on: 'surface', min: 4.5 },
  { text: 'wicket', on: 'surface', min: 4.5 },
  { text: 'extra', on: 'surface', min: 4.5 },
  { text: 'fielder', on: 'surface', min: 4.5 },
  { text: 'bowler', on: 'surface', min: 4.5 },
  { text: 'hero-ink', on: 'hero', min: 4.5 },
  { text: 'hero-muted', on: 'hero', min: 4.5 },
  { text: 'hero-score', on: 'hero', min: 3 },
  { text: 'tab-on-ink', on: 'tab-on', min: 4.5 },
];

/** Apply a theme to a root element (usually document.documentElement). */
export function applyTheme(
  root: { setAttribute(name: string, value: string): void },
  theme: ThemeId,
): void {
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-mode', THEME_INFO[theme].mode);
}
