import type { MatchDetails } from '../matches/api';
import type { Roster } from './session';

// Apart from use-scoring, so the live page doesn't download the outbox and sync.
export function rosterOf(match: MatchDetails): Roster {
  const players = (teamId: string) =>
    match.match_players
      .filter((entry) => entry.team_id === teamId)
      .map((entry) => ({ id: entry.players.id, name: entry.players.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  const keeper = (teamId: string) =>
    match.match_players.find((entry) => entry.team_id === teamId && entry.is_keeper)?.players.id ??
    null;
  return {
    home: {
      name: match.home.name,
      players: players(match.home.id),
      keeperId: keeper(match.home.id),
    },
    away: {
      name: match.away.name,
      players: players(match.away.id),
      keeperId: keeper(match.away.id),
    },
  };
}
