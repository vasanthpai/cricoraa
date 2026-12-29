import type { MatchResult } from '@cricoraa/engine';
import type { TeamSide } from '@cricoraa/schema';
import type { BattingLine, BowlingLine, InningsCard } from '../scoring/scorecard';
import { playerOfMatch } from '../live/match-band';
import { resultText, type Roster } from '../scoring/session';

/** One performer on the card, already written the way scorers write it. */
export type Performer = { name: string; figures: string; text: string };

export type SideSummary = {
  team: string;
  /** "85/3", or "Yet to bat". */
  score: string;
  overs: string | null;
  batters: Performer[];
  /** This side's bowlers, from the other side's innings. */
  bowlers: Performer[];
};

export type MatchSummary = {
  heading: string;
  status: string;
  finished: boolean;
  /** Ground and date, whichever are known. */
  details: string;
  sides: [SideSummary, SideSummary];
  /** "Super over: Tigers 11/1, Lions 8/2", when one was played. */
  superOver: string | null;
  /** "Player of the match: Lalit (Lions)", once the scorer has named one. */
  playerOfMatch: string | null;
};

const TOP = 2;

const performer = (name: string, figures: string): Performer => ({
  name,
  figures,
  text: `${name} ${figures}`,
});

/** Most runs first; level on runs, the quicker innings (fewer balls) first. */
const byRuns = (a: BattingLine, b: BattingLine) => b.runs - a.runs || a.balls - b.balls;
/** Most wickets first; level on wickets, fewer runs conceded first. */
const byWickets = (a: BowlingLine, b: BowlingLine) => b.wickets - a.wickets || a.runs - b.runs;

/**
 * What the shareable match card shows. Every number comes from the scorecard, which comes from
 * the engine's replay, so the card and the scorecard can never disagree.
 */
export function matchSummary({
  cards,
  result,
  roster,
  ground,
  date,
  playerOfMatchId = null,
}: {
  cards: InningsCard[];
  result: MatchResult | null;
  roster: Roster;
  playerOfMatchId?: string | null;
  ground: string | null;
  date: string;
}): MatchSummary {
  const main = cards.filter((card) => card.superOver === null);
  const side = (team: TeamSide): SideSummary => {
    // The latest innings counts (a match has one each; this is safe if that ever changes).
    const batted = main.filter((card) => card.battingSide === team).at(-1);
    const bowled = main.filter((card) => card.battingSide !== team).at(-1);
    return {
      team: roster[team].name,
      score: batted ? `${batted.runs}/${batted.wickets}` : 'Yet to bat',
      overs: batted ? batted.overs : null,
      batters: (batted?.batting ?? [])
        .filter((line) => line.balls > 0 || !line.notOut)
        .sort(byRuns)
        .slice(0, TOP)
        .map((line) =>
          performer(line.name, `${line.runs}${line.notOut ? '*' : ''} (${line.balls})`),
        ),
      bowlers: [...(bowled?.bowling ?? [])]
        .sort(byWickets)
        .slice(0, TOP)
        .map((line) => performer(line.name, `${line.wickets}/${line.runs} (${line.overs})`)),
    };
  };
  const superOvers = cards.filter((card) => card.superOver !== null);
  const award = playerOfMatch({ playerOfMatch: playerOfMatchId ?? undefined }, roster);
  return {
    heading: `${roster.home.name} v ${roster.away.name}`,
    status: result ? resultText(result, roster) : 'In progress',
    finished: result !== null,
    details: [ground, date].filter(Boolean).join(' · '),
    // The side that batted first goes first, as on a scorecard.
    sides:
      main[0]?.battingSide === 'away' ? [side('away'), side('home')] : [side('home'), side('away')],
    superOver:
      superOvers.length === 0
        ? null
        : `Super over: ${superOvers
            .map((card) => `${roster[card.battingSide].name} ${card.runs}/${card.wickets}`)
            .join(', ')}`,
    playerOfMatch: award ? `Player of the match: ${award.name} (${award.team})` : null,
  };
}
