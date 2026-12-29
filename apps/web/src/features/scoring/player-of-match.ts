import {
  suggestPlayerOfMatch,
  type MatchState,
  type PlayerOfMatchCandidate,
  type PlayerStats,
} from '@cricoraa/engine';
import {
  getTournamentRulesPreset,
  type ImpactWeights,
  type MatchEvent,
  type TeamSide,
} from '@cricoraa/schema';
import type { Roster } from './session';

const plural = (n: number, word: string, words = `${word}s`) => `${n} ${n === 1 ? word : words}`;

/** Quick matches have no tournament: they use the standard weights. */
export const STANDARD_IMPACT = getTournamentRulesPreset('standard').awards.impact;

export interface Choice {
  playerId: string;
  name: string;
  side: TeamSide;
  /** "45 (20) · 2/18 · 1 catch", or empty for a player who did nothing to count. */
  figures: string;
  /** Rounded impact with the win bonus; null for a player who did nothing to count. */
  score: number | null;
}

/** "45* (20) · 2/18 · 1 catch": what the player did, in the order a scorecard reads. */
export function figuresLine(p: PlayerStats): string {
  const parts: string[] = [];
  const bat = p.batting;
  if (bat.innings > 0) {
    parts.push(`${bat.runs}${bat.notOuts > 0 ? '*' : ''} (${bat.balls})`);
  }
  if (p.bowling.innings > 0) parts.push(`${p.bowling.wickets}/${p.bowling.runs}`);
  const f = p.fielding;
  if (f.catches > 0) parts.push(plural(f.catches, 'catch', 'catches'));
  if (f.runOuts > 0) parts.push(plural(f.runOuts, 'run out'));
  if (f.stumpings > 0) parts.push(plural(f.stumpings, 'stumping'));
  return parts.join(' · ');
}

/**
 * Everyone the scorer can name, best first: the players who took part in the suggestion's
 * order (the first is the suggestion), then the rest of both XIs. Empty if the match can't
 * be replayed.
 */
export function playerOfMatchChoices(
  state: MatchState,
  events: readonly MatchEvent[],
  roster: Roster,
  weights: ImpactWeights,
): Choice[] {
  const keepers: Partial<Record<TeamSide, string>> = {};
  for (const side of ['home', 'away'] as const) {
    const id = roster[side].keeperId;
    if (id) keepers[side] = id;
  }
  // Sides stand in for team ids, so a candidate's team is its side.
  const r = suggestPlayerOfMatch(
    {
      id: 'match',
      teams: { home: 'home', away: 'away' },
      conditions: state.conditions,
      events,
      keepers,
    },
    weights,
  );
  if (!r.ok) return [];
  const sideOf = new Map<string, TeamSide>();
  const names = new Map<string, string>();
  for (const side of ['home', 'away'] as const) {
    for (const p of roster[side].players) {
      sideOf.set(p.id, side);
      names.set(p.id, p.name);
    }
  }
  const took = r.value
    .filter((p: PlayerOfMatchCandidate) => names.has(p.playerId))
    .map((p) => ({
      playerId: p.playerId,
      name: names.get(p.playerId)!,
      side: sideOf.get(p.playerId)!,
      figures: figuresLine(p),
      score: Math.round(p.score),
    }));
  const seen = new Set(took.map((c) => c.playerId));
  const rest = (['home', 'away'] as const).flatMap((side) =>
    roster[side].players
      .filter((p) => !seen.has(p.id))
      .map((p) => ({ playerId: p.id, name: p.name, side, figures: '', score: null })),
  );
  return [...took, ...rest];
}
