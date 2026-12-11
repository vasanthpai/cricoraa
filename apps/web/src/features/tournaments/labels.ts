import type { TournamentRulesPresetKey } from '@cricoraa/schema';

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Setting up',
  live: 'Under way',
  completed: 'Finished',
};

export const RULES_PRESET_LABEL: Record<
  TournamentRulesPresetKey,
  { title: string; detail: string }
> = {
  standard: {
    title: 'Standard',
    detail: 'Win 2, tie or no result 1. Level on points: net run rate, then head-to-head.',
  },
  icc: {
    title: 'ICC style',
    detail: 'Win 2, tie or no result 1. Level on points: most wins, then net run rate.',
  },
  noShowPenalty: {
    title: 'No-show penalty',
    detail: 'Like Standard, but a team that doesn’t turn up loses a point.',
  },
};

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/** "3 Jan – 28 Feb", "From 3 Jan", or "" when no dates are set. */
export function datesText(startsOn: string | null, endsOn: string | null): string {
  const show = (d: string) => dateFormat.format(new Date(`${d}T00:00:00`));
  if (startsOn && endsOn) return `${show(startsOn)} – ${show(endsOn)}`;
  if (startsOn) return `From ${show(startsOn)}`;
  if (endsOn) return `Until ${show(endsOn)}`;
  return '';
}

export function whenText(iso: string | null): string {
  return iso ? dateTimeFormat.format(new Date(iso)) : 'Date to be set';
}
