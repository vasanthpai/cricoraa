import type { ReactNode } from 'react';

// The pieces every overlay scene is built from, in the Broadcast panel colours.

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="bg-panel text-panel-ink fixed bottom-8 left-8 max-w-xl px-6 py-4 text-xl">
      {children}
    </p>
  );
}

export function Mark() {
  return (
    <span className="bg-panel text-panel-ink font-display px-2.5 py-0.5 text-sm font-bold tracking-wide uppercase">
      Scored on Cricoraa
    </span>
  );
}

export function Panel({
  label,
  heading,
  children,
}: {
  label: string;
  heading: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={heading}
      className="text-panel-ink motion-safe:animate-overlay-in fixed top-[10rem] left-1/2 flex w-[77rem] -translate-x-1/2 flex-col"
    >
      <div className="bg-brand text-brand-ink flex justify-between px-7 py-3">
        <span className="font-display text-2xl font-bold uppercase">{label}</span>
        <span className="font-display text-2xl font-bold uppercase">{heading}</span>
      </div>
      {children}
      <div className="flex justify-end pt-2">
        <Mark />
      </div>
    </section>
  );
}

export function Rows({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div>
      <p className="font-display text-panel-muted pb-1 text-xl uppercase">{title}</p>
      {rows.map(([name, figure]) => (
        <p
          key={name}
          className="border-panel-row flex justify-between border-t py-2.5 text-2xl font-semibold"
        >
          <span>{name}</span>
          <span>{figure}</span>
        </p>
      ))}
    </div>
  );
}
