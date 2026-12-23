import { hasBothModes, setModeChoice, useAppMode, useAppTheme } from '../lib/theme';

/**
 * The sun and moon button in the computer's top bar (ADR 0025). Shown only when the theme has
 * both modes; a tap picks the other mode and saves it on this device.
 */
export function ModeSwitch() {
  const theme = useAppTheme();
  const mode = useAppMode();
  if (!hasBothModes(theme)) return null;
  const next = mode === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setModeChoice(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className="bg-surface-muted border-line text-ink flex size-10 shrink-0 items-center justify-center rounded-full border"
    >
      {next === 'light' ? (
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
