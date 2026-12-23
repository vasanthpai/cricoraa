import {
  hasBothModes,
  setModeChoice,
  useAppTheme,
  useModeChoice,
  type ModeChoice,
} from '../../lib/theme';

const CHOICES: { value: ModeChoice; label: string; hint: string }[] = [
  {
    value: 'system',
    label: 'Match my phone',
    hint: 'Light by day, dark at night if your phone does',
  },
  { value: 'light', label: 'Light', hint: 'Easiest to read outdoors' },
  { value: 'dark', label: 'Dark', hint: 'Easier on the eyes at night' },
];

/** Light, dark or the phone's setting (ADR 0025); only for a theme that has both. */
export function ModePicker() {
  const theme = useAppTheme();
  const current = useModeChoice();
  if (!hasBothModes(theme)) return null;
  const hint = CHOICES.find((choice) => choice.value === current)?.hint;
  return (
    <fieldset className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
      <legend className="text-ink-muted px-1 text-sm font-bold tracking-wide uppercase">
        Light or dark
      </legend>
      {/* A segmented control: each radio fills its button, so a tap anywhere picks it. */}
      <div className="border-line grid grid-cols-3 border-2">
        {CHOICES.map((choice) => (
          <label
            key={choice.value}
            className="has-checked:bg-brand has-checked:text-brand-ink text-ink-muted has-focus-visible:outline-brand relative flex min-h-11 cursor-pointer items-center justify-center px-2 py-2 text-center text-sm font-bold has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="mode"
              value={choice.value}
              checked={current === choice.value}
              onChange={() => setModeChoice(choice.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {choice.label}
            <span className="sr-only">: {choice.hint}</span>
          </label>
        ))}
      </div>
      {hint && <p className="text-ink-muted text-sm">{hint}.</p>}
      <p className="text-ink-muted text-sm">
        The scoring screen has its own sun button for bright days and floodlit evenings.
      </p>
    </fieldset>
  );
}
