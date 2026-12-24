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
 * Overs `bowlerId` has used, for the limit. By default a part over counts as a whole one; with
 * `partOverCountsAsOver` off, balls count, rounded up to overs.
 */
function oversUsed(c: PlayingConditions, inn: InningsState, bowlerId: string): number {
  const balls = inn.bowlers[bowlerId]?.legalBalls ?? 0;
  if (!c.partOverCountsAsOver) return Math.ceil(balls / c.ballsPerOver);
  // States saved before `oversBowledIn` existed count whole overs only.
  return inn.oversBowledIn?.[bowlerId] ?? Math.floor(balls / c.ballsPerOver);
}

/**
 * How many overs `bowlerId` will have used once they finish this over (or bowl the next one).
 */
function oversAfterThisOne(c: PlayingConditions, inn: InningsState, bowlerId: string): number {
  const ballsLeft = c.ballsPerOver - (inn.legalBalls % c.ballsPerOver);
  if (!c.partOverCountsAsOver) {
    const balls = inn.bowlers[bowlerId]?.legalBalls ?? 0;
    return Math.ceil((balls + ballsLeft) / c.ballsPerOver);
  }
  // Coming back into an over they already bowled in uses no new over.
  const already = inn.thisOverBowlerIds?.includes(bowlerId) ?? false;
  return oversUsed(c, inn, bowlerId) + (already ? 0 : 1);
}

/**
 * Why `bowlerId` may not bowl the next over, or finish this one, or `null`.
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
  const base = scaled(c, inn, c.maxOversPerBowler);
  const next = oversAfterThisOne(c, inn, bowlerId);
  if (next <= base) return null;

  const slots = c.bowlersAllowedMore
    .flatMap(({ bowlers, maxOvers }) => Array<number>(bowlers).fill(scaled(c, inn, maxOvers)))
    .sort((a, b) => b - a);
  if (slots.length === 0) return `This bowler has bowled the maximum ${base} overs.`;
  if (next > slots[0]!) return `The most any bowler may bowl is ${plural(slots[0]!, 'over')}.`;

  const counts = Object.keys(inn.bowlers)
    .filter((id) => id !== bowlerId)
    .map((id) => oversUsed(c, inn, id))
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
