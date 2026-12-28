import { replay, type MatchState } from '@cricoraa/engine';
import { parseMatchEvent, parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { fetchMatch, type MatchDetails } from '../matches/api';
import { namesUnknownPlayer } from '../matches/fix-match';

/** A backup in case the Realtime connection drops (bad mobile networks do that). */
const POLL_MS = 30_000;

export type LiveMatch =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | {
      status: 'ready';
      match: MatchDetails;
      events: MatchEvent[];
      state: MatchState | null;
      /** When the server last received balls; null before the first ball. */
      updatedAt: string | null;
      /** The balls there on opening have arrived: anything after them is news (the overlay). */
      loaded: boolean;
    };

/**
 * A public match for viewers: the setup, then the balls, replayed on the viewer's phone with the
 * same engine as the scorer's. Supabase Realtime announces each new snapshot; only the balls
 * after the last one held are fetched.
 */
export function useLiveMatch(matchId: string): LiveMatch {
  const [match, setMatch] = useState<MatchDetails | null | undefined>(undefined);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const held = useRef<MatchDetails | null>(null);
  const lastSeq = useRef(-1);
  const fetching = useRef(false);
  const again = useRef(false);

  useEffect(() => {
    let cancelled = false;
    lastSeq.current = -1;

    const fetchNew = async () => {
      if (!supabase) return;
      // An update while fetching: fetch once more afterwards instead of losing it.
      if (fetching.current) {
        again.current = true;
        return;
      }
      fetching.current = true;
      try {
        const { data } = await supabase
          .from('match_events')
          .select('seq, payload')
          .eq('match_id', matchId)
          .gt('seq', lastSeq.current)
          .order('seq');
        const { data: snapshot } = await supabase
          .from('match_snapshots')
          .select('updated_at')
          .eq('match_id', matchId)
          .maybeSingle();
        if (cancelled) return;
        if (data && data.length > 0) {
          const fresh = data.map((row) => parseMatchEvent(row.payload));
          // The XI was fixed after this page opened: get the new name before showing the ball. A
          // corrected ball may come with a note from support.
          if (
            held.current &&
            (fresh.some((event) => event.type === 'correction') ||
              namesUnknownPlayer(fresh, held.current))
          ) {
            const found = await fetchMatch(matchId).catch(() => null);
            if (cancelled) return;
            if (found) {
              held.current = found;
              setMatch(found);
            }
          }
          lastSeq.current = data.at(-1)!.seq;
          setEvents((shown) => [...shown, ...fresh]);
        }
        setLoaded(true);
        if (snapshot) setUpdatedAt(snapshot.updated_at);
        else if (lastSeq.current >= 0) {
          // There was a score and now there isn't: the match was made private or taken down.
          const found = await fetchMatch(matchId).catch(() => held.current);
          if (!cancelled && !found) setMatch(null);
        }
      } finally {
        fetching.current = false;
        if (again.current && !cancelled) {
          again.current = false;
          void fetchNew();
        }
      }
    };

    void fetchMatch(matchId)
      .then((found) => {
        if (cancelled) return;
        held.current = found;
        setMatch(found);
        if (found) void fetchNew();
      })
      .catch(() => {
        if (!cancelled) setMatch(null);
      });

    const channel = supabase
      ?.channel(`live:${matchId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_snapshots',
          filter: `match_id=eq.${matchId}`,
        },
        () => void fetchNew(),
      )
      // Balls that arrived while the channel was joining (or reconnecting after the viewer's
      // network dropped) sent no notice to this page: catch up once it is listening.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void fetchNew();
      });
    const timer = setInterval(() => void fetchNew(), POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [matchId]);

  const state = useMemo(() => {
    if (!match) return null;
    const result = replay(parsePlayingConditions(match.playing_conditions), events);
    return result.ok ? result.value : null;
  }, [match, events]);

  if (match === undefined) return { status: 'loading' };
  if (match === null) return { status: 'unavailable' };
  return { status: 'ready', match, events, state, updatedAt, loaded };
}
