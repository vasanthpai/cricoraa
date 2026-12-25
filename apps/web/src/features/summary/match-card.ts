import { useEffect } from 'react';
import { IMAGE_BUCKET } from '../../lib/image-url';
import { supabase } from '../../lib/supabase';
import { reportError } from '../../lib/telemetry';
import type { MatchSummary } from './summary';
import { matchCardPath, matchCardUrl } from './match-card-url';
import { previewCardJpeg } from './preview-card';

// Loaded when an action needs it, so pages that only read (the live page) skip the outbox.
const outbox = () => import('../../lib/outbox');

export { matchCardPath, matchCardUrl };

/** What the card shows, so a phone uploads again only when that changes (a corrected ball). */
export const cardKey = (summary: MatchSummary) =>
  JSON.stringify([
    summary.status,
    summary.sides.map((side) => [side.team, side.score, side.overs]),
  ]);

/** Whether this phone should make the card: a finished public match that this person scores. */
export function shouldUploadCard(
  match: { visibility: string; created_by: string; assigned_scorer_id: string | null },
  summary: MatchSummary,
  userId: string | null,
): boolean {
  return (
    summary.finished &&
    match.visibility === 'public' &&
    userId !== null &&
    (match.created_by === userId || match.assigned_scorer_id === userId)
  );
}

const settingKey = (matchId: string) => `card:${matchId}`;

/**
 * Uploads the match card for the live link's preview (#62) once the match is over, and again if
 * the result changes. Best effort: without signal it tries the next time the screen opens.
 */
export function useMatchCardUpload(
  match: { id: string; visibility: string; created_by: string; assigned_scorer_id: string | null },
  summary: MatchSummary,
  userId: string | null,
) {
  const wanted = shouldUploadCard(match, summary, userId);
  const key = cardKey(summary);
  useEffect(() => {
    if (!wanted || !supabase || !navigator.onLine) return;
    const client = supabase;
    let cancelled = false;
    void (async () => {
      if (
        (await (await outbox()).db.settings.get(settingKey(match.id)))?.value === key ||
        cancelled
      )
        return;
      const blob = await previewCardJpeg(summary);
      if (cancelled) return;
      const { error } = await client.storage
        .from(IMAGE_BUCKET)
        .upload(matchCardPath(match.id), blob, {
          contentType: 'image/jpeg',
          upsert: true,
          // A corrected result replaces it; the preview adds a version to the address.
          cacheControl: '300',
        });
      if (error) throw error;
      await (await outbox()).db.settings.put({ key: settingKey(match.id), value: key });
    })().catch((error: unknown) => reportError(error, { where: 'matchCard', matchId: match.id }));
    return () => {
      cancelled = true;
    };
    // `summary` changes with every render; `key` says when what it shows has changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, key, match.id]);
}
