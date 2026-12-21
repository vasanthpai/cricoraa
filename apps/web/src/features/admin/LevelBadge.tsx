import type { Level } from './health';

const LEVELS: Record<Level, { text: string; className: string }> = {
  good: { text: '✓ Fine', className: 'text-boundary border-boundary' },
  watch: { text: '! Look', className: 'text-extra border-extra' },
  bad: { text: '✕ Problem', className: 'text-wicket border-wicket' },
  off: { text: '– Not checked', className: 'text-ink-muted border-line' },
};

/** A word and a sign, never colour alone. */
export function LevelBadge({ level }: { level: Level }) {
  const { text, className } = LEVELS[level];
  return (
    <span
      className={`rounded-button shrink-0 border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${className}`}
    >
      {text}
    </span>
  );
}
