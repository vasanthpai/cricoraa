import { useState, type ReactNode } from 'react';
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
 * handing each to its real owner.
 */
export function HandOver({ teamId, teamName }: { teamId: string; teamName: string }) {
  const [open, setOpen] = useState(false);
  const invite = useOwnerInvite(teamId, open);
  const create = useCreateOwnerInvite(teamId);
  const revoke = useRevokeOwnerInvite(teamId);
  return (
    <HandOverPanel
      what="team"
      open={open}
      onOpen={() => setOpen(true)}
      shareText={handOverShareText(teamName)}
      waitingUntil={invite.data?.expires_at}
      busy={create.isPending || revoke.isPending}
      onMake={() => create.mutateAsync()}
      onStop={() => revoke.mutateAsync()}
    >
      <p className="text-ink-muted text-sm">
        Send this link to the person who should own {teamName}. When they accept, they choose the
        captain and can hand it on; you no longer manage the team. Its matches and tournaments stay
        as they are.
      </p>
    </HandOverPanel>
  );
}

/** Makes, shows once, shares and stops a hand-over link: one person, one use, two days. */
export function HandOverPanel({
  what,
  open,
  onOpen,
  shareText,
  waitingUntil,
  busy,
  onMake,
  onStop,
  children,
}: {
  what: 'team' | 'tournament';
  open: boolean;
  onOpen: () => void;
  shareText: string;
  /** When an unused link made earlier runs out, if there is one. */
  waitingUntil: string | undefined;
  busy: boolean;
  onMake: () => Promise<{ token: string; expiresAt: string }>;
  onStop: () => Promise<unknown>;
  /** What handing over means. */
  children: ReactNode;
}) {
  const online = useOnline();
  const [made, setMade] = useState<{ token: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="text-ink-muted self-start text-sm font-semibold"
      >
        Hand over the {what}…
      </button>
    );
  }
  const run = async <T,>(action: () => Promise<T>, done: (result: T) => void) => {
    setError(null);
    try {
      done(await action());
    } catch {
      setError(saveErrorMessage());
    }
  };
  const url = made && joinUrl(window.location.origin, made.token);
  return (
    <section
      aria-label={`Hand over the ${what}`}
      className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4"
    >
      <h2 className="text-lg font-bold">Hand over the {what}</h2>
      {children}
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
            text={shareText}
            label="Share link"
            className="bg-brand text-brand-ink rounded-button self-start px-4 py-2 text-sm font-semibold"
          />
        </>
      ) : (
        waitingUntil && (
          <p className="text-sm">
            A hand-over link is waiting {untilText(waitingUntil)}. Make a new one to send it again;
            the old one stops.
          </p>
        )
      )}
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={!online || busy}
          onClick={() => void run(onMake, setMade)}
          className={SECONDARY}
        >
          {waitingUntil || url ? 'Make a new hand-over link' : 'Make a hand-over link'}
        </button>
        {(waitingUntil || url) && (
          <button
            type="button"
            disabled={!online || busy}
            onClick={() => void run(onStop, () => setMade(null))}
            className="text-wicket text-sm font-semibold disabled:opacity-60"
          >
            Stop the hand-over
          </button>
        )}
      </div>
    </section>
  );
}
