import { useRef, useState, type ReactNode } from 'react';
import { ImageProblem } from '../lib/images';
import { useOnline } from '../lib/use-online';

/** Choose, replace or remove a logo or banner. Saved straight away, apart from the form around it. */
export function ImageField({
  label,
  hint,
  hasImage,
  onSave,
  children,
}: {
  label: string;
  hint: string;
  hasImage: boolean;
  /** `null` removes the picture. */
  onSave: (file: File | null) => Promise<unknown>;
  /** What it looks like now. */
  children: ReactNode;
}) {
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (file: File | null) => {
    setError(null);
    setSaving(true);
    try {
      await onSave(file);
    } catch (cause) {
      setError(
        cause instanceof ImageProblem
          ? cause.message
          : `Couldn’t save the ${label.toLowerCase()}. Check your connection and try again.`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <p className="text-sm font-semibold">{label}</p>
      {children}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label={`Choose a ${label.toLowerCase()}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // So the same file can be chosen again after a failure.
          event.target.value = '';
          if (file) void save(file);
        }}
      />
      <div className="flex gap-4">
        <button
          type="button"
          disabled={!online || saving}
          onClick={() => input.current?.click()}
          className="text-brand font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving…' : `${hasImage ? 'Change' : 'Add'} ${label.toLowerCase()}`}
        </button>
        {hasImage && (
          <button
            type="button"
            disabled={!online || saving}
            onClick={() => void save(null)}
            className="text-ink-muted font-semibold disabled:opacity-60"
          >
            Remove {label.toLowerCase()}
          </button>
        )}
      </div>
      <p className="text-ink-muted text-sm">{hint}</p>
      {error && (
        <p role="alert" className="text-wicket text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
