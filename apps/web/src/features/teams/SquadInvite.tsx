import { useState } from 'react';
import { useOnline } from '../../lib/use-online';
import { ShareLink } from '../live/ShareLiveLink';
import { saveErrorMessage } from './api';
import { FormError, PrimaryButton } from './fields';
import {
  inviteShareText,
  joinUrl,
  untilText,
  useCreateSquadInvite,
  useRevokeSquadInvite,
  useSquadInvite,
} from './invites';

const LINK_BUTTON = 'text-brand text-sm font-semibold disabled:opacity-60';

/**
 * The team owner's invite link. Players open it, sign in and join the squad, or claim the name
 * the team already typed in for them. The link is shown only when it is made (the database keeps
 * just a hash), so the owner shares it there and then.
 */
export function SquadInvite({ teamId, teamName }: { teamId: string; teamName: string }) {
  const online = useOnline();
  const invite = useSquadInvite(teamId, true);
  const create = useCreateSquadInvite(teamId);
  const revoke = useRevokeSquadInvite(teamId);
  const [made, setMade] = useState<{ token: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const makeLink = () => {
    setError(null);
    setCopied(false);
    create.mutate(undefined, {
      onSuccess: setMade,
      onError: () => setError(saveErrorMessage()),
    });
  };
  const stopLink = () => {
    setError(null);
    revoke.mutate(undefined, {
      onSuccess: () => setMade(null),
      onError: () => setError(saveErrorMessage()),
    });
  };

  const url = made && joinUrl(window.location.origin, made.token);
  const working = invite.data;

  return (
    <section
      id="invite-players"
      aria-label="Invite players"
      className="bg-surface border-line rounded-card flex scroll-mt-24 flex-col gap-3 border p-4"
    >
      <h2 className="text-lg font-bold">Invite players</h2>
      {url ? (
        <>
          <p className="text-sm">
            Share this link in your team’s group. It works {untilText(made.expiresAt)}. Players sign
            in, then join, or pick their name if you’ve already added them.
          </p>
          <input
            readOnly
            aria-label="Invite link"
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            className="bg-surface-muted border-line text-ink rounded-button w-full border px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap items-center gap-3">
            <ShareLink
              url={url}
              what="inviteLink"
              text={inviteShareText(teamName)}
              label="Share link"
            />
            <button
              type="button"
              className={LINK_BUTTON}
              onClick={() =>
                void navigator.clipboard?.writeText(url).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-ink-muted text-xs">
            You’ll see this link only now. Lost it? Make a new one; the old one stops.
          </p>
        </>
      ) : working ? (
        <p className="text-sm">
          A link is working {untilText(working.expires_at)}. Make a new one to share it again; the
          old one stops.
        </p>
      ) : (
        <p className="text-ink-muted text-sm">
          Send players a link so they join on their own phones, instead of typing every name.
        </p>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="button" onClick={makeLink} disabled={!online || create.isPending}>
          {working || url ? 'Make a new link' : 'Make an invite link'}
        </PrimaryButton>
        {(working || url) && (
          <button
            type="button"
            onClick={stopLink}
            disabled={!online || revoke.isPending}
            className="text-wicket text-sm font-semibold disabled:opacity-60"
          >
            Stop the link
          </button>
        )}
      </div>
    </section>
  );
}
