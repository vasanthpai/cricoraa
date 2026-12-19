import { createMatch, replay, type MatchState } from '@cricoraa/engine';
import {
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEvent,
  type TeamSide,
} from '@cricoraa/schema';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appendEvent, db, loadEvents } from '../../lib/outbox';
import { catchUpWithServer, restoreFromServer, sync } from '../../lib/sync-client';
import { fetchMatch, matchKeys, type MatchDetails } from '../matches/api';
import { helpOpenUntil } from '../matches/fix-match';
import { battingFirst } from '../matches/setup';
import type { Names, Roster } from './session';

/**
 * The match setup for scoring. Its rules and teams never change after the match is created, and
 * its toss and XIs only when a mistake is fixed, so a copy saved on the phone opens at once (no
 * waiting on a slow or absent network) and is refreshed from the server in the background. The
 * first open needs the server.
 */
function useScoringMatch(matchId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: matchKeys.scoring(matchId),
    queryFn: async (): Promise<MatchDetails | null> => {
      const refresh = async () => {
        const match = await fetchMatch(matchId);
        if (match) await db.matches.put({ matchId, match, savedAt: Date.now() });
        return match;
      };
      const saved = await db.matches.get(matchId);
      if (saved) {
        // A fix made on another phone before this one took over shows as soon as it is here.
        void refresh()
          .then((match) => match && queryClient.setQueryData(matchKeys.scoring(matchId), match))
          .catch(() => undefined);
        return saved.match as MatchDetails;
      }
      return refresh();
    },
    networkMode: 'always',
    staleTime: Infinity,
    retry: false,
  });
}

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

export type ScoringSession = {
  match: MatchDetails;
  roster: Roster;
  names: Names;
  battingFirst: TeamSide;
  events: MatchEvent[];
  state: MatchState;
  /** The engine's message when the stored events can't be replayed (should never happen). */
  replayError: string | null;
  /** Validates with the engine, saves on the phone, then updates the screen. */
  record: (event: MatchEvent) => Promise<string | null>;
  /** Replaces this phone's scoring with the server's (after a conflict). */
  adoptServerScoring: () => Promise<string | null>;
};

const HELP_POLL_MS = 10_000;

/**
 * `continuing`: this phone was already the scoring phone, so its own events are current. Any
 * other phone starts from the server's events (scoring was handed or taken over to it).
 */
export function useScoringSession(matchId: string, continuing: boolean) {
  const match = useScoringMatch(matchId);
  const [events, setEvents] = useState<MatchEvent[] | null>(null);
  const saving = useRef(false);

  // Send anything waiting (the lock was taken by the scoring gate; offline: retried).
  useEffect(() => {
    void sync.sync(matchId);
  }, [matchId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let loaded = await loadEvents(matchId);
      // Scoring just came to this phone (or it has nothing yet): the server's events are the
      // match. Offline, carry on with this phone's copy.
      if (!continuing || loaded.length === 0) {
        loaded = (await restoreFromServer(matchId).catch(() => null)) ?? loaded;
      }
      if (!cancelled) setEvents(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, continuing]);

  // Support may have fixed the match since this phone last scored it: pick that up when scoring
  // opens, when the scorer comes back to the app, and every few seconds while help is open.
  const loaded = events !== null;
  // A ref, not a dependency: the match often says help has ended while a catch-up is on its way.
  // Restarting the effect then would drop entries already saved on the phone, and the screen
  // would keep the old score.
  const helping = useRef(false);
  useEffect(() => {
    helping.current = match.data ? helpOpenUntil(match.data) !== null : false;
  }, [match.data]);
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    const catchUp = async () => {
      if (document.visibilityState !== 'visible' || saving.current) return;
      const newer = await catchUpWithServer(matchId);
      if (newer && !cancelled) setEvents(newer);
    };
    void catchUp();
    document.addEventListener('visibilitychange', catchUp);
    const timer = setInterval(() => {
      if (helping.current) void catchUp();
    }, HELP_POLL_MS);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', catchUp);
      clearInterval(timer);
    };
  }, [loaded, matchId]);

  const adoptServerScoring = useCallback(async (): Promise<string | null> => {
    const restored = await restoreFromServer(matchId).catch(() => null);
    if (!restored) return 'Couldn’t load the server’s scoring. Check your connection.';
    setEvents(restored);
    void sync.sync(matchId);
    return null;
  }, [matchId]);

  const conditions = useMemo(
    () => (match.data ? parsePlayingConditions(match.data.playing_conditions) : null),
    [match.data],
  );
  const replayed = useMemo(
    () => (conditions && events ? replay(conditions, events) : null),
    [conditions, events],
  );

  const record = useCallback(
    async (event: MatchEvent): Promise<string | null> => {
      if (!conditions || !events || saving.current) return null;
      // Only schema-valid events (defaults filled in) are checked, saved and later synced.
      let parsed: MatchEvent;
      try {
        parsed = parseMatchEvent(event);
      } catch {
        return 'That entry isn’t valid. Please try again.';
      }
      const next = [...events, parsed];
      const result = replay(conditions, next);
      if (!result.ok) return result.error.message;
      saving.current = true;
      try {
        await appendEvent(matchId, parsed);
        setEvents(next);
        // Saved on the phone first; the server gets it when there's signal.
        void sync.sync(matchId);
        return null;
      } catch {
        return 'Couldn’t save on this phone. Check the storage space and try again.';
      } finally {
        saving.current = false;
      }
    },
    [conditions, events, matchId],
  );

  const session = useMemo((): ScoringSession | null => {
    if (!match.data || !events || !replayed || !conditions) return null;
    const roster = rosterOf(match.data);
    const names = Object.fromEntries(
      [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
    );
    const toss = match.data.toss;
    return {
      match: match.data,
      roster,
      names,
      battingFirst: toss ? battingFirst(toss) : 'home',
      events,
      // A log the engine rejects is shown as an error over an empty match, never hidden.
      state: replayed.ok ? replayed.value : createMatch(conditions),
      replayError: replayed.ok ? null : replayed.error.message,
      record,
      adoptServerScoring,
    };
  }, [match.data, events, replayed, conditions, record, adoptServerScoring]);

  return { session, loading: match.isPending || events === null, failed: match.isError };
}
