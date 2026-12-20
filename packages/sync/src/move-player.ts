import { replay, type MatchState } from '@cricoraa/engine';
import { parseMatchEvent, parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { z } from 'zod';

/**
 * Support gives everything scored under a wrong name to the right player, and puts that player in
 * the XI (ADR 0022). Both in one transaction, so the log never names someone who isn't playing.
 */
export const MovePlayerRequestSchema = z.object({
  action: z.literal('movePlayer'),
  matchId: z.guid(),
  /** The admin's phone or computer: the scorer lock applies to support too. */
  deviceId: z.guid(),
  outId: z.guid(),
  inId: z.guid(),
});
export type MovePlayerRequest = z.infer<typeof MovePlayerRequestSchema>;

export type MovePlayerResponse = { ok: true } | { ok: false; message: string };

export type MoveOutcome =
  | { kind: 'saved' }
  /** A ball arrived since `load`. */
  | { kind: 'stale' }
  /** The database's reason, in words for the admin. */
  | { kind: 'refused'; message: string };

export interface MovePlayerStore {
  load(
    matchId: string,
  ): Promise<{ playingConditions: unknown; events: { seq: number; event: unknown }[] } | null>;
  /** admin_move_player: checks the help, the lock and the squad, then writes everything. */
  move(args: {
    matchId: string;
    deviceId: string;
    outId: string;
    inId: string;
    nextSeq: number;
    state: MatchState;
  }): Promise<MoveOutcome>;
}

const no = (status: number, message: string) => ({ status, body: { ok: false as const, message } });

export async function handleMovePlayer(
  body: unknown,
  isAdmin: boolean,
  store: MovePlayerStore,
): Promise<{ status: number; body: MovePlayerResponse }> {
  if (!isAdmin) return no(403, 'Only a platform admin can do this.');
  const parsed = MovePlayerRequestSchema.safeParse(body);
  if (!parsed.success) return no(400, 'Bad request.');
  const { matchId, deviceId, outId, inId } = parsed.data;
  const event: MatchEvent = { type: 'replacePlayer', playerId: outId, byId: inId };

  for (let attempt = 0; attempt < 3; attempt++) {
    const loaded = await store.load(matchId);
    if (!loaded) return no(404, 'Match not found.');
    const replayed = replay(parsePlayingConditions(loaded.playingConditions), [
      ...loaded.events.map((stored) => parseMatchEvent(stored.event)),
      event,
    ]);
    if (!replayed.ok) return no(422, replayed.error.message);
    const outcome = await store.move({
      matchId,
      deviceId,
      outId,
      inId,
      nextSeq: (loaded.events.at(-1)?.seq ?? -1) + 1,
      state: replayed.value,
    });
    if (outcome.kind === 'saved') return { status: 200, body: { ok: true } };
    if (outcome.kind === 'refused') return no(422, outcome.message);
  }
  return no(409, 'Balls are arriving right now. Try again in a minute.');
}
