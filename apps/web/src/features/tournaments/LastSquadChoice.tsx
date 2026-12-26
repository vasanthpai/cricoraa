/** Whether teams start from their last tournament's squad or their whole current squad. */
export function LastSquadChoice({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-5 shrink-0"
      />
      <span>
        <span className="font-semibold">Start from the last tournament’s squad</span>
        <span className="text-ink-muted block text-sm">
          For a team that has played one: its players then, and anyone who joined since. Otherwise
          the whole squad. You can tick anyone else later.
        </span>
      </span>
    </label>
  );
}
