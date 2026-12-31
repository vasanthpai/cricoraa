import { careerStats, type MatchState, type PlayerStats, type StatsMatch } from '@cricoraa/engine';
import { getTournamentRulesPreset, parseMatchEvent, type MatchEvent } from '@cricoraa/schema';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { playerBalls } from '../cards/balls';
import { resultText } from '../scoring/result-text';
import { allPages } from '../tournaments/stats-api';
import type { Appearance } from './career';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

/** Event ids go in the request URL, so matches are asked for a few dozen at a time. */
const CHUNK = 40;

export type PlayerPage = {
  player: {
    id: string;
    name: string;
    nickname: string | null;
    role: string | null;
    batting_style: string | null;
    bowling_style: string | null;
    jersey_number: number | null;
    /** Set once the player has claimed the record with their own account. */
    claimed: boolean;
  };
  teams: {
    id: string;
    name: string;
    short_name: string | null;
    logo_path: string | null;
    colour: string | null;
    isCaptain: boolean;
  }[];
  career: PlayerStats | null;
  /** Started matches with the player in the XI, also those where they did nothing yet. */
  namedIn: number;
  /** Newest first. */
  appearances: Appearance[];
};

/**
 * Everything on a player page: their details, teams and figures from every match the viewer can
 * see (public matches, and the viewer's own). Like tournament stats, worked out from the balls
 * and never stored. A record claimed by an account counts with the account's other records, so
 * runs follow the person from team to team.
 */
export function usePlayerPage(playerId: string) {
  return useQuery({
    queryKey: ['players', 'page', playerId],
    queryFn: async (): Promise<PlayerPage | null> => {
      const { data: player, error } = await client()
        .from('players')
        .select('id, name, nickname, role, batting_style, bowling_style, jersey_number, profile_id')
        .eq('id', playerId)
        .maybeSingle();
      if (error) throw error;
      if (!player) return null;

      let ids = [player.id];
      if (player.profile_id) {
        const { data: records, error: recordsError } = await client()
          .from('players')
          .select('id')
          .eq('profile_id', player.profile_id);
        if (recordsError) throw recordsError;
        ids = [player.id, ...records.map((r) => r.id).filter((id) => id !== player.id)];
      }

      const [squads, played] = await Promise.all([
        client()
          .from('team_players')
          .select('is_captain, teams(id, name, short_name, logo_path, colour)')
          .in('player_id', ids)
          .is('left_at', null),
        allPages((from, to) =>
          client()
            .from('match_players')
            .select(
              `match_id, player_id, team_id, is_keeper,
               matches!inner(id, created_at, scheduled_at, home_team_id, away_team_id,
                 tournaments(name),
                 home:teams!matches_home_team_id_fkey(name),
                 away:teams!matches_away_team_id_fkey(name),
                 match_snapshots(state))`,
            )
            .in('player_id', ids)
            .order('match_id')
            .range(from, to),
        ),
      ]);
      if (squads.error) throw squads.error;

      // Only matches with a ball bowled, each once, newest first.
      const seen = new Set<string>();
      const matches = played
        .filter((row) => !seen.has(row.match_id) && seen.add(row.match_id))
        .map((row) => {
          const m = row.matches;
          const state = (m.match_snapshots?.state ?? null) as unknown as MatchState | null;
          return { row, m, state, playedAt: m.scheduled_at ?? m.created_at };
        })
        .filter((x) => x.state && x.state.innings.length > 0)
        .sort((a, b) => b.playedAt.localeCompare(a.playedAt));

      const events = new Map<string, MatchEvent[]>();
      const matchIds = [...new Set(matches.map((x) => x.m.id))];
      for (let i = 0; i < matchIds.length; i += CHUNK) {
        const chunk = matchIds.slice(i, i + CHUNK);
        const rows = await allPages((from, to) =>
          client()
            .from('match_events')
            .select('match_id, seq, payload')
            .in('match_id', chunk)
            .order('match_id')
            .order('seq')
            .range(from, to),
        );
        for (const row of rows) {
          const list = events.get(row.match_id) ?? [];
          list.push(parseMatchEvent(row.payload));
          events.set(row.match_id, list);
        }
      }

      const statsMatches: StatsMatch[] = matches.map(({ row, m, state }) => {
        const side = row.team_id === m.home_team_id ? 'home' : 'away';
        return {
          id: m.id,
          teams: { home: m.home_team_id, away: m.away_team_id },
          conditions: state!.conditions,
          events: events.get(m.id) ?? [],
          // Only the player's own side matters here: their catches as keeper.
          keepers: row.is_keeper ? { [side]: row.player_id } : {},
        };
      });
      // A career has no tournament rules: impact uses the standard weights (not shown yet).
      const r = careerStats(statsMatches, ids, getTournamentRulesPreset('standard').awards.impact);
      if (!r.ok) throw new Error(r.error.message);

      const byMatch = new Map(r.value.matches.map((x) => [x.matchId, x.figures]));
      const appearances: Appearance[] = matches.flatMap(({ row, m, state, playedAt }) => {
        const figures = byMatch.get(m.id);
        if (!figures) return [];
        const home = row.team_id === m.home_team_id;
        const names = {
          home: { name: m.home?.name ?? 'Home' },
          away: { name: m.away?.name ?? 'Away' },
        };
        const playerOfMatch = !!state!.playerOfMatch && ids.includes(state!.playerOfMatch);
        // Only a match with something to put on a player card keeps its balls.
        const milestone =
          playerOfMatch ||
          figures.batting.fifties + figures.batting.hundreds > 0 ||
          figures.bowling.fiveWickets + figures.bowling.hatTricks > 0;
        return [
          {
            matchId: m.id,
            playedAt,
            opponent: (home ? names.away : names.home).name,
            team: (home ? names.home : names.away).name,
            tournament: m.tournaments?.name ?? null,
            ballsPerOver: state!.conditions.ballsPerOver,
            figures,
            result: state!.result ? resultText(state!.result, names) : null,
            playerOfMatch,
            balls: milestone ? playerBalls(state!.conditions, events.get(m.id) ?? [], ids) : null,
          },
        ];
      });

      const { profile_id, ...details } = player;
      return {
        player: { ...details, claimed: profile_id !== null },
        teams: squads.data.flatMap((s) =>
          s.teams ? [{ ...s.teams, isCaptain: s.is_captain }] : [],
        ),
        career: r.value.career,
        namedIn: matches.length,
        appearances,
      };
    },
  });
}

/** The player record linked to this account, for a "your player profile" link; null if none. */
export function useMyPlayer(userId: string | null) {
  return useQuery({
    queryKey: ['players', 'mine', userId],
    enabled: userId !== null,
    queryFn: async () => {
      const { data, error } = await client()
        .from('players')
        .select('id, name')
        .eq('profile_id', userId!)
        .order('created_at')
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
