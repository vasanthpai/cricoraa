import { z } from 'zod';

/**
 * What the scorer's phone sends to `submit-events`, and what comes back. Shared by the phone's
 * sync and the edge function so the two can't drift apart.
 *
 * `seq` numbers a match's events from 0, in the order they were scored on the phone (the
 * outbox order). `clientId` is the idempotency key: sending an event twice is harmless.
 */
export const MAX_BATCH = 200;

// Postgres uuids; `guid` accepts any well-formed id, not only RFC 4122 versions.
const id = z.guid();

export const SubmitRequestSchema = z.object({
  matchId: id,
  /** The phone sending, as held in the scorer lock. */
  deviceId: id,
  events: z
    .array(z.object({ clientId: id, seq: z.number().int().min(0), event: z.unknown() }))
    .min(1)
    .max(MAX_BATCH),
});
export type SubmitRequest = z.infer<typeof SubmitRequestSchema>;
export type OutgoingEvent = SubmitRequest['events'][number];

export type SubmitErrorCode =
  | 'badRequest' // 400: the body isn't a valid request
  | 'notSignedIn' // 401
  | 'notScorer' // 403: not the match creator, or this phone doesn't hold the scorer lock
  | 'notFound' // 404
  | 'outOfOrder' // 409: resend from `lastSeq + 1`
  | 'rejected' // 422: the event at `seq` is invalid or the engine refused it
  | 'serverError'; // 500

export type SubmitResponse =
  | { ok: true; lastSeq: number; duplicate?: true }
  | {
      ok: false;
      code: SubmitErrorCode;
      message: string;
      /** outOfOrder: the last seq the server holds (-1 when it has none). */
      lastSeq?: number;
      /** rejected: the event the server refused. */
      seq?: number;
    };

export const STATUS: Record<SubmitErrorCode, number> = {
  badRequest: 400,
  notSignedIn: 401,
  notScorer: 403,
  notFound: 404,
  outOfOrder: 409,
  rejected: 422,
  serverError: 500,
};
