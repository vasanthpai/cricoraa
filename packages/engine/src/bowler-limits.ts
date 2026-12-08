import type { PlayingConditions } from '@cricoraa/schema';
import type { InningsState } from './types';

/**
 * Scales an over limit to this innings. In a reduced innings it shrinks with the overs, rounded
 * up (20 overs / 4 each → 10 overs / 2 each; 12 overs → 3 each), as playing conditions usually say.
 */
function scaled(c: PlayingConditions, inn: InningsState, overs: number): number {
  const full = c.oversPerInnings === null ? null : c.oversPerInnings * c.ballsPerOver;
  if (full === null || inn.ballsLimit === null || inn.ballsLimit === full) return overs;
  return Math.ceil((overs * inn.ballsLimit) / full);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Why `bowlerId` may not start the next over, or `null`. Only completed overs count, so a bowler
 * who finished someone else's over has not used up an over of their own.
 *
 * With `bowlersAllowedMore`, the bowlers past the normal limit must fit the allowances, first
 * come first served: sort their over counts and the allowance slots from high to low, and each
 * count must fit the slot beside it.
 */
export function bowlerOverLimitError(
  c: PlayingConditions,
  inn: InningsState,
  bowlerId: string,
): string | null {
  if (c.maxOversPerBowler === null) return null;
  const completed = (id: string) => Math.floor((inn.bowlers[id]?.legalBalls ?? 0) / c.ballsPerOver);
  const base = scaled(c, inn, c.maxOversPerBowler);
  const next = completed(bowlerId) + 1;
  if (next <= base) return null;

  const slots = c.bowlersAllowedMore
    .flatMap(({ bowlers, maxOvers }) => Array<number>(bowlers).fill(scaled(c, inn, maxOvers)))
    .sort((a, b) => b - a);
  if (slots.length === 0) return `This bowler has bowled the maximum ${base} overs.`;
  if (next > slots[0]!) return `The most any bowler may bowl is ${plural(slots[0]!, 'over')}.`;

  const counts = Object.keys(inn.bowlers)
    .filter((id) => id !== bowlerId)
    .map(completed)
    .filter((overs) => overs > base)
    .concat(next)
    .sort((a, b) => b - a);
  const clash = counts.findIndex((overs, i) => i >= slots.length || overs > slots[i]!);
  if (clash === -1) return null;

  const overs = counts[clash]!;
  const allowed = slots.filter((slot) => slot >= overs).length;
  const bowlers = allowed === 1 ? '1 bowler' : `${allowed} bowlers`;
  return overs === base + 1
    ? `Only ${bowlers} may bowl more than ${plural(base, 'over')}.`
    : `Only ${bowlers} may bowl ${plural(overs, 'over')}.`;
}
