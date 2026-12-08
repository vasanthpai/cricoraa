import type { ComponentProps } from 'react';
import { useOnline } from '../../lib/use-online';

export function TextField({ label, ...input }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input
        {...input}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
      />
    </label>
  );
}

export function PrimaryButton({ children, ...button }: ComponentProps<'button'>) {
  return (
    <button
      {...button}
      className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold disabled:opacity-60"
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
