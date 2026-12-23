import type { ComponentProps } from 'react';
import { useOnline } from '../../lib/use-online';

const FIELD = 'bg-surface border-line rounded-button border px-3 py-3 text-base font-normal';

export function TextField({ label, ...input }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input {...input} className={FIELD} />
    </label>
  );
}

export function SelectField({
  label,
  empty,
  options,
  ...select
}: {
  label: string;
  /** The choice that means "not filled in". */
  empty: string;
  options: Record<string, string>;
} & ComponentProps<'select'>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select {...select} className={FIELD}>
        <option value="">{empty}</option>
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TextAreaField({ label, ...area }: { label: string } & ComponentProps<'textarea'>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <textarea rows={4} {...area} className={FIELD} />
    </label>
  );
}

export function PrimaryButton({ children, ...button }: ComponentProps<'button'>) {
  return (
    <button
      {...button}
      className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-lg font-bold tracking-wide uppercase disabled:opacity-60"
    >
      {children}
    </button>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-wicket text-sm">
      {message}
    </p>
  );
}

/** Teams are edited online only (docs/adr/0010); offline the last loaded list stays readable. */
export function OfflineNotice() {
  const online = useOnline();
  if (online) return null;
  return (
    <p className="bg-surface-muted text-ink-muted rounded-card px-4 py-3 text-sm">
      You’re offline — connect to edit teams. Scoring still works offline.
    </p>
  );
}
