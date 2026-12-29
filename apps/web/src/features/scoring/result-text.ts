import type { MatchResult } from '@cricoraa/engine';
import type { TeamSide } from '@cricoraa/schema';

// Its own file, with types only, so lists of matches (the home page) can word a result without
// downloading the engine.
const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/** "Lions won by 25 runs", "Match tied", "Tigers won: walkover (Lions did not play)". */
export function resultText(
  result: MatchResult | null,
  roster: Record<TeamSide, { name: string }>,
): string {
  if (!result) return 'Match over';
  if (result.kind === 'tie') return 'Match tied';
  if (result.kind === 'noResult') return 'No result';
  const winner = roster[result.winner].name;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const m = result.margin;
  switch (m.type) {
    case 'runs':
      return `${winner} won by ${plural(m.runs, 'run')}`;
    case 'wickets':
      return (
        `${winner} won by ${plural(m.wickets, 'wicket')}` +
        (m.ballsRemaining ? ` with ${plural(m.ballsRemaining, 'ball')} left` : '')
      );
    case 'conceded':
      return `${winner} won: ${roster[other(result.winner)].name} conceded`;
    case 'superOver':
      return `${winner} won the super over`;
    case 'boundaryCount':
      return `${winner} won on boundary count`;
    case 'coinToss':
      return `${winner} won on the coin toss`;
    case 'awarded': {
      const loser = roster[other(result.winner)].name;
      if (m.reason === 'walkover') return `${winner} won: walkover (${loser} did not play)`;
      if (m.reason === 'forfeit') return `${winner} won: ${loser} forfeited`;
      return `${winner} were awarded the match`;
    }
  }
}
