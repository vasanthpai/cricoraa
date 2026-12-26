import { replay } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { fetchMatch } from '../matches/api';

export type RecordOutcome =
  | { kind: 'saved' }
  /** On this phone, not on the server yet; sync keeps trying. */
  | { kind: 'waiting' }
  /** Another phone is the scoring phone: the organizer must choose to take over. */
  | { kind: 'held' }
  | { kind: 'failed'; message: string };

/**
 * Records a result without play (walkover, abandoned…), or undoes one, as a match event. It
 * takes the same path as a ball: the scorer lock, the engine, this phone's outbox, then
 * `submit-events`. Undo, audit and the table then work as for any other match (ADR 0016).
 */
export async function recordMatchEvent(
  matchId: string,
  event: MatchEvent,
  takeOver = false,
): Promise<RecordOutcome> {
  const failed = (message: string): RecordOutcome => ({ kind: 'failed', message });
  // Loaded here, when a result is recorded: visitors to the public tournament page, which
  // shares this code, never download the outbox and sync.
  const [{ appendEvent, loadEvents }, { restoreFromServer, sync }] = await Promise.all([
    import('../../lib/outbox'),
    import('../../lib/sync-client'),
  ]);
  const claim = await sync.claim(matchId, takeOver);
  if (claim.kind === 'held') return { kind: 'held' };
  if (claim.kind === 'notAllowed') return failed('Only the organizer can record this result.');
  if (claim.kind === 'unknown') return failed('No connection. Try again when you have signal.');

  // As on the scoring screen: any phone but the last scoring phone starts from the server.
  let events = await loadEvents(matchId);
  if (!claim.continuing || events.length === 0) {
    events = (await restoreFromServer(matchId)) ?? events;
  }
  const match = await fetchMatch(matchId);
  if (!match) return failed('Match not found.');
  const conditions = parsePlayingConditions(match.playing_conditions);
  const before = replay(conditions, events);
  if (before.ok && before.value.innings.length > 0) {
    // The screen can be a minute behind: never decide a match that is being played.
    return failed('This match has already started. Open it to score it.');
  }
  const result = replay(conditions, [...events, event]);
  if (!result.ok) return failed(result.error.message);

  await appendEvent(matchId, event);
  const state = await sync.sync(matchId);
  switch (state.kind) {
    case 'synced':
      return { kind: 'saved' };
    case 'offline':
    case 'syncing':
      return { kind: 'waiting' };
    case 'conflict':
      // The server's events win; this phone drops the one it just added.
      await restoreFromServer(matchId);
      return failed('This match was changed on another phone. Check it and try again.');
    case 'rejected':
    case 'error':
      return failed(state.message);
    default:
      return failed('Couldn’t save the result. Open the match to see why.');
  }
}
