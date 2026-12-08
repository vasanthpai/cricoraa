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
  if (label === '4' || label === '6') return 'border-boundary text-boundary';
  return 'border-line text-ink';
}
