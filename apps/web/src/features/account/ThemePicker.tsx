import { THEME_INFO, THEMES } from '@cricoraa/themes';
import { setAppTheme, themeFlags, useAppTheme } from '../../lib/theme';

/** Shown only when the theme-picker flag is on (ADR 0014); otherwise everyone gets the default. */
export function ThemePicker() {
  const current = useAppTheme();
  if (!themeFlags.picker) return null;
  return (
    <fieldset className="bg-surface border-line rounded-card flex flex-col gap-2 border p-4">
      <legend className="px-1 font-semibold">Theme</legend>
      {THEMES.map((theme) => (
        <label
          key={theme}
          className="rounded-button flex min-h-11 cursor-pointer items-center gap-3 px-2"
        >
          <input
            type="radio"
            name="theme"
            value={theme}
            checked={current === theme}
            onChange={() => setAppTheme(theme)}
            className="accent-brand size-5"
          />
          <span>
            <span className="block font-semibold">{THEME_INFO[theme].name}</span>
            <span className="text-ink-muted block text-sm">{THEME_INFO[theme].description}</span>
          </span>
        </label>
      ))}
      <p className="text-ink-muted text-sm">
        The scoring screen uses a light theme in sunlight; switch that off with the sun button while
        scoring.
      </p>
    </fieldset>
  );
}
