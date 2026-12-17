import { useState } from 'react';
import { useOnline } from '../../lib/use-online';
import { ShareLink } from '../live/ShareLiveLink';
import { FormError } from '../teams/fields';
import {
  joinUrl,
  scorerShareText,
  useCreateScorerInvite,
  useRemoveScorer,
  useScorerInvite,
} from '../teams/invites';
import { tournamentErrorMessage } from './api';

/**
 * The organizer sends one person a link to score this fixture: they toss, pick the XIs and
 * score it with the usual scorer lock. The organizer can still score it, take the lock over, or
 * take scoring back. The link is shown only when it is made.
 */
export function FixtureScorer({
  matchId,
  names,
  assigned,
  onClose,
}: {
  matchId: string;
  names: { home: string; away: string };
  /** Someone accepted a link for this match. */
  assigned: boolean;
  onClose: () => void;
}) {
  const online = useOnline();
  const invite = useScorerInvite(matchId, !assigned);
  const create = useCreateScorerInvite(matchId);
  const remove = useRemoveScorer(matchId);
  const [made, setMade] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = made && joinUrl(window.location.origin, made);

  const makeLink = () => {
    setError(null);
    create.mutate(undefined, {
      onSuccess: ({ token }) => setMade(token),
      onError: (cause) => setError(tournamentErrorMessage(cause)),
    });
  };
  const takeBack = () => {
    setError(null);
    remove.mutate(undefined, {
      onSuccess: () => setMade(null),
      onError: (cause) => setError(tournamentErrorMessage(cause)),
    });
  };

  return (
    <section
      aria-label="Scorer"
      className="border-line rounded-card flex flex-col gap-3 border border-dashed p-3 text-sm"
    >
      {assigned ? (
        <p>
          A scorer accepted the link: they can start and score this match. You can still score it
          yourself.
        </p>
      ) : url ? (
        <>
          <p>Send this link to the person scoring this match. It works once.</p>
          <input
            readOnly
            aria-label="Scorer link"
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            className="bg-surface-muted border-line text-ink rounded-button w-full border px-3 py-2"
          />
          <ShareLink
            url={url}
            what="inviteLink"
            text={scorerShareText(names.home, names.away)}
            label="Share link"
            className="bg-brand text-brand-ink rounded-button self-start px-4 py-2 font-semibold"
          />
        </>
      ) : invite.data ? (
        <p>A scorer link is waiting to be used. Make a new one to send it again.</p>
      ) : (
        <p className="text-ink-muted">
          Can’t be at this ground? Send someone a link to score this match.
        </p>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-4 font-semibold">
        {!assigned && (
          <button
            type="button"
            onClick={makeLink}
            disabled={!online || create.isPending}
            className="text-brand disabled:opacity-60"
          >
            {url || invite.data ? 'Make a new scorer link' : 'Make a scorer link'}
          </button>
        )}
        {(assigned || url || invite.data) && (
          <button
            type="button"
            onClick={takeBack}
            disabled={!online || remove.isPending}
            className="text-wicket disabled:opacity-60"
          >
            {assigned ? 'Take scoring back' : 'Stop the link'}
          </button>
        )}
        <button type="button" onClick={onClose} className="text-ink-muted">
          Close
        </button>
      </div>
    </section>
  );
}
