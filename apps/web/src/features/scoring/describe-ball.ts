import type { BallEvent } from '@cricoraa/schema';

/** Short label for a delivery in the "this over" strip: "4", "W", "1wd", "nb4", "2b". */
export function describeBall(e: BallEvent): string {
  if (e.wicket) return 'W';
  switch (e.extra) {
    case 'wide':
      return e.extraRuns > 0 ? `${e.extraRuns + 1}wd` : 'wd';
    case 'noBall':
      if (e.extraRuns > 0) return `nb+${e.extraRuns}${e.noBallRunsKind === 'legBye' ? 'lb' : 'b'}`;
      return e.batRuns > 0 ? `nb${e.batRuns}` : 'nb';
    case 'bye':
      return `${e.extraRuns}b`;
    case 'legBye':
      return `${e.extraRuns}lb`;
    default:
      return e.batRuns === 0 ? '•' : String(e.batRuns);
  }
}

/** Colour tokens for a ball label: wickets red, extras amber, boundaries highlighted. */
export function ballStyle(label: string): string {
  if (label.includes('W')) return 'border-wicket text-wicket';
  if (/wd|nb|b|lb/.test(label)) return 'border-extra text-extra';
  if (label === '4') return 'border-boundary text-boundary';
  if (label === '6') return 'border-six text-six';
  return 'border-line text-ink';
}

/**
 * The same ball on the score panel: wickets, fours and sixes filled, extras outlined, the rest
 * quiet, all in colours that read on the panel.
 */
export function panelBallStyle(label: string): string {
  if (label.includes('W')) return 'bg-panel-wicket border-panel-wicket text-panel';
  if (/wd|nb|b|lb/.test(label)) return 'border-panel-extra text-panel-extra';
  if (label === '4') return 'bg-panel-four border-panel-four text-panel';
  if (label === '6') return 'bg-panel-six border-panel-six text-panel';
  return 'border-panel-muted text-panel-ink';
}
