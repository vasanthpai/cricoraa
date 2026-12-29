import type { CommentaryLine } from '../commentary/commentary';
import type { InningsCard } from '../scoring/scorecard';
import type { LoggedBall } from '../scoring/session';

/** The full board (score, batters, bowler) or the score beside a ball-by-ball feed. */
export type ScreenLayout = 'board' | 'feed';
export type ScreenOptions = { layout: ScreenLayout; moments: boolean };

/** The link's settings, read leniently: people type these on a TV remote. */
export function screenOptions(search: string): ScreenOptions {
  const params = new URLSearchParams(search);
  return {
    layout: params.get('layout') === 'feed' ? 'feed' : 'board',
    moments: params.get('moments') !== 'off',
  };
}

export function screenLink(origin: string, matchId: string, options: ScreenOptions): string {
  const params = new URLSearchParams();
  if (options.layout !== 'board') params.set('layout', options.layout);
  if (!options.moments) params.set('moments', 'off');
  const query = params.toString();
  return `${origin}/screen/${matchId}${query ? `?${query}` : ''}`;
}

export type FeedRow = { id: string; over: string; label: string; text: string };

/**
 * The latest deliveries, newest first: the commentary's words with the ball's own label for its
 * circle. Each delivery has one line with an over and one logged ball, in the same order.
 */
export function feedRows(lines: CommentaryLine[], log: LoggedBall[], count: number): FeedRow[] {
  const deliveries = lines.filter((line) => line.over !== null);
  const offset = log.length - deliveries.length;
  return deliveries
    .map((line, i) => ({
      id: line.id,
      over: line.over!,
      label: log[i + offset]?.label ?? '',
      text: line.text,
    }))
    .slice(-count)
    .reverse();
}

export type LastWicket = { name: string; score: string; howOut: string; fall: string };

/** The current innings' latest wicket, as the bottom of a scoreboard shows it. */
export function lastWicket(cards: InningsCard[]): LastWicket | null {
  const card = cards.at(-1);
  const fall = card?.fallOfWickets.at(-1);
  if (!card || !fall) return null;
  const out = [...card.batting].reverse().find((b) => !b.notOut && b.name === fall.name);
  if (!out) return null;
  return {
    name: out.name,
    score: `${out.runs} (${out.balls})`,
    howOut: out.howOut,
    fall: `${fall.runs}/${fall.wicket}`,
  };
}
