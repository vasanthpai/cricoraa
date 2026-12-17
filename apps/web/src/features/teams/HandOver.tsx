import { useState } from 'react';
import { useOnline } from '../../lib/use-online';
import { ShareLink } from '../live/ShareLiveLink';
import { saveErrorMessage } from './api';
import { FormError } from './fields';
import {
  handOverShareText,
  joinUrl,
  untilText,
  useCreateOwnerInvite,
  useOwnerInvite,
  useRevokeOwnerInvite,
} from './invites';

const SECONDARY =
  'bg-surface border-line text-ink rounded-button border px-4 py-3 font-semibold disabled:opacity-60';

/**
 * The owner gives the team to someone else, typically the organizer who typed in every team
 * handing each to its real owner. One person, one use, two days; the link is shown only once.
 */
export function HandOver({ teamId, teamName }: { teamId: string; teamName: string }) {
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const invite = useOwnerInvite(teamId, open);
  const create = useCreateOwnerInvite(teamId);
  const revoke = useRevokeOwnerInvite(teamId);
  const [made, setMade] = useState<{ token: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-ink-muted self-start text-sm font-semibold"
      >
        Hand over the team…
      </button>
    );
  }
  const url = made && joinUrl(window.location.origin, made.token);
  const working = invite.data;
  return (
    <section
      aria-label="Hand over the team"
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
    >
      <h2 className="font-semibold">Hand over the team</h2>
      <p className="text-ink-muted text-sm">
        Send this link to the person who should own {teamName}. When they accept, they choose the
        captain and can hand it on; you no longer manage the team. Its matches and tournaments stay
        as they are.
      </p>
      {url ? (
        <>
          <input
            readOnly
            aria-label="Hand-over link"
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            className="bg-surface-muted border-line text-ink rounded-button w-full border px-3 py-2 text-sm"
          />
          <p className="text-sm">
            Works once, {untilText(made.expiresAt)}. Send it to one person only.
          </p>
          <ShareLink
            url={url}
            what="inviteLink"
            text={handOverShareText(teamName)}
            label="Share link"
            className="bg-brand text-brand-ink rounded-button self-start px-4 py-2 text-sm font-semibold"
          />
        </>
      ) : (
        working && (
          <p className="text-sm">
            A hand-over link is waiting {untilText(working.expires_at)}. Make a new one to send it
            again; the old one stops.
          </p>
        )
      )}
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={!online || create.isPending}
          onClick={() => {
            setError(null);
            create.mutate(undefined, {
              onSuccess: setMade,
              onError: () => setError(saveErrorMessage()),
            });
          }}
          className={SECONDARY}
        >
          {working || url ? 'Make a new hand-over link' : 'Make a hand-over link'}
        </button>
        {(working || url) && (
          <button
            type="button"
            disabled={!online || revoke.isPending}
            onClick={() => {
              setError(null);
              revoke.mutate(undefined, {
                onSuccess: () => setMade(null),
                onError: () => setError(saveErrorMessage()),
              });
            }}
            className="text-wicket text-sm font-semibold disabled:opacity-60"
          >
            Stop the hand-over
          </button>
        )}
      </div>
    </section>
  );
}
