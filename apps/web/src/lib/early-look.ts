/**
 * Which theme and mode a page shows (ADR 0014, ADR 0025).
 *
 * This function is also inlined into index.html (see vite.config.ts) and runs before the first
 * paint, so a light page never flashes dark. It must stay self-contained: no imports, no
 * helpers outside it, and only browser features every supported phone has.
 */
/** Where the person's choices are saved on the phone. */
export const THEME_KEY = 'cricoraa:theme';
export const MODE_KEY = 'cricoraa:mode';

export type LookInput = {
  search: string;
  savedTheme: string | null;
  savedMode: string | null;
  prefersDark: boolean;
  defaultTheme: string;
  picker: boolean;
  /** Each theme's modes; the first is its own. */
  modes: Record<string, readonly string[]>;
};

export function chooseLook(input: LookInput): { theme: string; mode: string } {
  const has = (id: string | null): id is string =>
    id !== null && Object.prototype.hasOwnProperty.call(input.modes, id);
  const isMode = (mode: string | null): mode is string => mode === 'light' || mode === 'dark';
  const params = new URLSearchParams(input.search);

  const fromLink = params.get('theme');
  const theme = has(fromLink)
    ? fromLink
    : input.picker && has(input.savedTheme)
      ? input.savedTheme
      : input.defaultTheme;

  // A link can preview a mode; then the person's own choice; then the phone's setting.
  const modeLink = params.get('mode');
  const wanted = isMode(modeLink)
    ? modeLink
    : isMode(input.savedMode)
      ? input.savedMode
      : input.prefersDark
        ? 'dark'
        : 'light';
  const own = input.modes[theme] ?? ['light'];
  return { theme, mode: own.indexOf(wanted) >= 0 ? wanted : own[0]! };
}
