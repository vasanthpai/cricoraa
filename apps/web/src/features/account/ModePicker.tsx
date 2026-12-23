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
  return (
    <fieldset className="bg-surface border-line rounded-card flex flex-col gap-2 border p-4">
      <legend className="px-1 font-semibold">Light or dark</legend>
      {CHOICES.map((choice) => (
        <label
          key={choice.value}
          className="rounded-button flex min-h-11 cursor-pointer items-center gap-3 px-2"
        >
          <input
            type="radio"
            name="mode"
            value={choice.value}
            checked={current === choice.value}
            onChange={() => setModeChoice(choice.value)}
            className="accent-brand size-5"
          />
          <span>
            <span className="block font-semibold">{choice.label}</span>
            <span className="text-ink-muted block text-sm">{choice.hint}</span>
          </span>
        </label>
      ))}
      <p className="text-ink-muted text-sm">
        The scoring screen has its own sun button for bright days and floodlit evenings.
      </p>
    </fieldset>
  );
}
