import type { CommentaryLine } from '../commentary/commentary';
import type { InningsCard } from '../scoring/scorecard';
import type { Roster } from '../scoring/session';

export type Performer = { id: string; name: string; team: string; figure: string };

/** The two best batters and two best bowlers of the match so far, batters first. */
export function topPerformers(cards: InningsCard[], roster: Roster): Performer[] {
  const other = (side: 'home' | 'away') => (side === 'home' ? 'away' : 'home');
  const batters = cards
    .flatMap((card) => card.batting.map((b) => ({ b, team: roster[card.battingSide].name })))
    .filter(({ b }) => b.runs > 0)
    .sort((x, y) => y.b.runs - x.b.runs || x.b.balls - y.b.balls)
    .slice(0, 2)
    .map(({ b, team }) => ({
      id: b.playerId,
      name: b.name,
      team,
      figure: `${b.runs}${b.notOut ? '*' : ''} (${b.balls})`,
    }));
  const bowlers = cards
    .flatMap((card) => card.bowling.map((w) => ({ w, team: roster[other(card.battingSide)].name })))
    .filter(({ w }) => w.wickets > 0)
    .sort((x, y) => y.w.wickets - x.w.wickets || x.w.runs - y.w.runs)
    .slice(0, 2)
    .map(({ w, team }) => ({
      id: w.playerId,
      name: w.name,
      team,
      figure: `${w.wickets}/${w.runs}`,
    }));
  return [...batters, ...bowlers];
}

/** The last few deliveries, newest first, for a glance beside the scorecard. */
export function latestBalls(lines: CommentaryLine[], count = 3): CommentaryLine[] {
  return lines
    .filter((line) => line.over !== null)
    .slice(-count)
    .reverse();
}
