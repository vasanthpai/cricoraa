import type { CommentaryLine } from './commentary';

const BALL_CHIP: Record<CommentaryLine['kind'], string> = {
  four: 'border-boundary text-boundary',
  six: 'border-boundary text-boundary',
  wicket: 'border-wicket text-wicket',
  extra: 'border-extra text-extra',
  runs: 'border-line text-ink',
  dot: 'border-line text-ink-muted',
  info: 'border-line text-ink-muted',
  overEnd: 'border-line text-ink',
  inningsEnd: 'border-line text-ink',
  result: 'border-line text-ink',
};

/** Ball-by-ball commentary, newest first. Milestones and wickets stand out. */
export function CommentaryFeed({ lines }: { lines: CommentaryLine[] }) {
  if (lines.length === 0) return <p className="text-ink-muted">No balls scored yet.</p>;
  return (
    <ol aria-label="Commentary" className="flex flex-col gap-2">
      {[...lines].reverse().map((line) => (
        <li key={line.id}>
          <Line line={line} />
        </li>
      ))}
    </ol>
  );
}

function Line({ line }: { line: CommentaryLine }) {
  if (line.kind === 'result' || line.kind === 'inningsEnd') {
    return (
      <p className="bg-hero text-hero-ink rounded-card font-display px-4 py-3 font-bold">
        {line.text}
      </p>
    );
  }
  if (line.kind === 'overEnd') {
    return (
      <p className="bg-surface-muted border-line rounded-card font-score border px-4 py-2 text-sm font-semibold">
        {line.text}
      </p>
    );
  }
  if (line.kind === 'info' || line.over === null) {
    return <p className="text-ink-muted px-4 py-1 text-sm italic">{line.text}</p>;
  }
  const big = line.kind === 'wicket' || line.kind === 'four' || line.kind === 'six';
  return (
    <div className="bg-surface border-line rounded-card flex gap-3 border px-3 py-2.5">
      <span
        className={`font-score flex h-10 min-w-12 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${BALL_CHIP[line.kind]}`}
      >
        {line.over}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className={big ? 'font-semibold' : undefined}>{line.text}</p>
        {line.note && <p className="text-bowler text-sm font-semibold">{line.note}</p>}
        {line.milestones.map((m) => (
          <p
            key={m.kind + m.text}
            className="bg-brand text-brand-ink rounded-tab self-start px-2 py-0.5 text-sm font-bold"
          >
            {m.text}
          </p>
        ))}
        {line.score && <p className="text-ink-muted font-score text-xs">{line.score}</p>}
      </div>
    </div>
  );
}
