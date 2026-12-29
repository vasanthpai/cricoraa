import { formatOvers, type MatchResult } from '@cricoraa/engine';
import type { TeamSide } from '@cricoraa/schema';
import { resultText, type Roster } from '../scoring/session';

/** The parts of the match state the band reads, so tests can build it by hand. */
export type BandState = {
  conditions: { ballsPerOver: number };
  innings: {
    battingSide: TeamSide;
    runs: number;
    wickets: number;
    legalBalls: number;
    target: number | null;
    ballsLimit: number | null;
    superOver: number | null;
    closed: unknown;
  }[];
  result: MatchResult | null;
  /** Named by the scorer after the result (ADR 0032). */
  playerOfMatch?: string;
};

export type TeamLine = {
  side: TeamSide;
  /** "81/7", or "120/10 & 81/7" when a side bats twice; null before it bats. */
  score: string | null;
  overs: string | null;
  batting: boolean;
};

/** One line per team for the score band, in batting order: its score and whether it is in. */
export function teamLines(state: BandState | null): TeamLine[] {
  // Super overs go in the status line, not into the team's score.
  const innings = (state?.innings ?? []).filter((inn) => inn.superOver === null);
  const first = innings[0]?.battingSide ?? 'home';
  const order: TeamSide[] = first === 'home' ? ['home', 'away'] : ['away', 'home'];
  const current = state?.innings.at(-1);
  return order.map((side) => {
    const own = innings.filter((inn) => inn.battingSide === side);
    const last = own.at(-1);
    return {
      side,
      score: last ? own.map((inn) => `${inn.runs}/${inn.wickets}`).join(' & ') : null,
      overs: last && state ? formatOvers(last.legalBalls, state.conditions.ballsPerOver) : null,
      batting:
        !!current && state?.result === null && current.battingSide === side && !current.closed,
    };
  });
}

/** The line under the teams: the result, or what the chasing side needs. */
export function statusLine(state: BandState | null, roster: Roster): string | null {
  if (!state) return null;
  if (state.result) return resultText(state.result, roster);
  const inn = state.innings.at(-1);
  if (!inn || inn.closed || inn.target === null) return null;
  const need = Math.max(0, inn.target - inn.runs);
  const name = roster[inn.battingSide].name;
  const prefix = inn.superOver !== null ? 'Super over: ' : '';
  if (inn.ballsLimit === null) return `${prefix}${name} need ${need} to win`;
  const balls = inn.ballsLimit - inn.legalBalls;
  return `${prefix}${name} need ${need} from ${balls} ${balls === 1 ? 'ball' : 'balls'}`;
}

/** The player of the match and their team, once the scorer has named one. */
export function playerOfMatch(
  state: Pick<BandState, 'playerOfMatch'> | null,
  roster: Roster,
): { name: string; team: string } | null {
  const id = state?.playerOfMatch;
  if (!id) return null;
  for (const side of ['home', 'away'] as const) {
    const player = roster[side].players.find((p) => p.id === id);
    if (player) return { name: player.name, team: roster[side].name };
  }
  return null;
}

/** The tag above the teams: the tournament (a link where the viewer can open it), or a quick match. */
export type MatchContext = { label: string; to: string | null };

export function matchContext({
  tournamentId,
  tournament,
  userId,
}: {
  tournamentId: string | null;
  /** Null when there is none, or the viewer can't read it (a private tournament). */
  tournament: { name: string; slug: string; owner_id?: string | null } | null;
  userId: string | null;
}): MatchContext {
  if (!tournamentId) return { label: 'Quick match', to: null };
  if (!tournament) return { label: 'Tournament match', to: null };
  const mine = !!userId && tournament.owner_id === userId;
  return {
    label: tournament.name,
    to: mine ? `/tournaments/${tournamentId}` : `/t/${tournament.slug}`,
  };
}
