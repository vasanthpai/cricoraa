import { useEffect, useRef, useState } from 'react';
import type { CommentaryLine, Milestone } from './commentary';

/**
 * Pops a banner when a milestone arrives while the page is open: a fifty, a hat-trick, the
 * result. Milestones already in the match when the page loaded are history, not news.
 */
export function Celebration({ lines }: { lines: CommentaryLine[] }) {
  const seen = useRef<Set<string> | null>(null);
  const [shown, setShown] = useState<{ key: string; milestones: Milestone[] } | null>(null);

  useEffect(() => {
    const withMilestones = lines.filter((l) => l.milestones.length > 0);
    if (seen.current === null) {
      seen.current = new Set(withMilestones.map((l) => l.id + l.text));
      return;
    }
    const fresh = withMilestones.filter((l) => !seen.current!.has(l.id + l.text));
    for (const l of fresh) seen.current.add(l.id + l.text);
    const latest = fresh.at(-1);
    if (latest) setShown({ key: latest.id + latest.text, milestones: latest.milestones });
  }, [lines]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), 4500);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
    >
      {shown && (
        <div
          key={shown.key}
          className="bg-brand text-brand-ink rounded-card ring-bg motion-safe:animate-celebrate flex flex-col items-center px-5 py-3 text-center shadow-2xl ring-4"
        >
          <p className="text-xs font-bold tracking-widest uppercase opacity-80">Milestone</p>
          {shown.milestones.map((m) => (
            <p key={m.kind + m.text} className="font-display text-lg font-bold">
              {m.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
