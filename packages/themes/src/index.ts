/**
 * The looks (ADR 0014, ADR 0025). Broadcast is the default; the others are picked by flag, the
 * theme picker or a `?theme=` link.
 */
export const THEMES = ['broadcast', 'floodlight', 'clubhouse', 'matchday'] as const;
export type ThemeId = (typeof THEMES)[number];
export type ColorMode = 'light' | 'dark';

export const DEFAULT_THEME: ThemeId = 'broadcast';
/** The light theme the scorer gets in sunlight (dark screens wash out outdoors). */
export const SUNLIGHT_THEME: ThemeId = 'clubhouse';

/** A theme's modes; the first is the one it gets when no mode is asked for. */
export const THEME_INFO: Record<
  ThemeId,
  { name: string; modes: readonly ColorMode[]; description: string }
> = {
  broadcast: {
    name: 'Broadcast',
    modes: ['light', 'dark'],
    description: 'Like a TV score graphic, light or dark',
  },
  floodlight: { name: 'Floodlight', modes: ['dark'], description: 'Dark, like a night match' },
  clubhouse: { name: 'Clubhouse', modes: ['light'], description: 'Classic scorebook' },
  matchday: { name: 'Matchday', modes: ['light'], description: 'Bold and bright' },
};

/** Every look a test must check: each theme in each of its modes. */
export const LOOKS: { theme: ThemeId; mode: ColorMode }[] = THEMES.flatMap((theme) =>
  THEME_INFO[theme].modes.map((mode) => ({ theme, mode })),
);

/** The mode a theme shows: the wanted one if the theme has it, otherwise the theme's own. */
export function themeMode(theme: ThemeId, wanted?: ColorMode | null): ColorMode {
  const { modes } = THEME_INFO[theme];
  return wanted && modes.includes(wanted) ? wanted : modes[0]!;
}

/**
 * What the scorer sees in sunlight: the theme's own light mode if it has one, so the look stays
 * the same outdoors; otherwise the sunlight theme.
 */
export function sunlightLook(theme: ThemeId): { theme: ThemeId; mode: ColorMode } {
  return THEME_INFO[theme].modes.includes('light')
    ? { theme, mode: 'light' }
    : { theme: SUNLIGHT_THEME, mode: 'light' };
}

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
  'accent',
  'accent-ink',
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
  'panel',
  'panel-ink',
  'panel-muted',
  'panel-score',
  'panel-brand',
  'panel-extra',
  'six',
  'panel-four',
  'panel-six',
  'panel-wicket',
  'panel-row',
  // The two sides in match charts: told apart by colour-blind readers too (#68).
  'chart-home',
  'chart-away',
] as const;

/** Shape and type tokens every theme must define. */
export const STYLE_TOKEN_NAMES = [
  'radius-card',
  'radius-button',
  'radius-tab',
  'button-cut',
  'button-clip',
  'button-focus-offset',
  'panel-pad',
  'heading-mark',
  'panel-stripe',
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
  { text: 'accent-ink', on: 'accent', min: 4.5 },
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
  { text: 'panel-ink', on: 'panel', min: 4.5 },
  { text: 'panel-muted', on: 'panel', min: 4.5 },
  { text: 'panel-brand', on: 'panel', min: 4.5 },
  { text: 'panel-score', on: 'panel', min: 3 },
  { text: 'panel-extra', on: 'panel', min: 4.5 },
  { text: 'six', on: 'surface', min: 4.5 },
  // Chart lines and bars are graphics: 3:1 against the surface they sit on.
  { text: 'chart-home', on: 'surface', min: 3 },
  { text: 'chart-away', on: 'surface', min: 3 },
  // Filled balls in the score panel carry the panel's own colour as text.
  { text: 'panel', on: 'panel-four', min: 4.5 },
  { text: 'panel', on: 'panel-six', min: 4.5 },
  { text: 'panel', on: 'panel-wicket', min: 4.5 },
  { text: 'panel-ink', on: 'panel-row', min: 4.5 },
  { text: 'panel-muted', on: 'panel-row', min: 4.5 },
];

/**
 * Apply a theme to a root element (usually document.documentElement), in the wanted mode if the
 * theme has it.
 */
export function applyTheme(
  root: { setAttribute(name: string, value: string): void },
  theme: ThemeId,
  mode?: ColorMode | null,
): void {
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-mode', themeMode(theme, mode));
}
