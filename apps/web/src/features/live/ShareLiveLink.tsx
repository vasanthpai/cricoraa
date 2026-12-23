import { track } from '../../lib/telemetry';

/** The public address of a match's live score. */
export const liveUrl = (matchId: string) => `${window.location.origin}/m/${matchId}`;

/** The public address of a tournament. */
export const tournamentUrl = (slug: string) => `${window.location.origin}/t/${slug}`;

const BUTTON = 'bg-brand text-brand-ink rounded-button cut px-4 py-2 text-sm font-semibold';

export function ShareLiveLink({
  matchId,
  text,
  label = 'Share live link',
  className,
}: {
  matchId: string;
  text: string;
  label?: string;
  className?: string;
}) {
  return (
    <ShareLink
      url={liveUrl(matchId)}
      what="liveLink"
      text={text}
      label={label}
      className={className}
    />
  );
}

/**
 * Shares a public link with the phone's share sheet, or with WhatsApp where there is none
 * (most desktop browsers). WhatsApp is where grassroots cricket links travel.
 */
export function ShareLink({
  url,
  what,
  text,
  label,
  className = BUTTON,
}: {
  url: string;
  what: 'liveLink' | 'tournamentLink' | 'inviteLink' | 'blogPost';
  text: string;
  label: string;
  className?: string;
}) {
  const share = async () => {
    track('share_clicked', { what });
    if (navigator.share) {
      try {
        await navigator.share({ title: text, text, url });
        return;
      } catch (error) {
        // The viewer closed the share sheet: nothing more to do.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank');
  };
  return (
    <button type="button" onClick={() => void share()} className={className}>
      {label}
    </button>
  );
}
