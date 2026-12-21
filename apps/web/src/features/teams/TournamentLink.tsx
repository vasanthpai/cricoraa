import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { imageUrl } from '../../lib/images';
import { useOnline } from '../../lib/use-online';
import { rememberNext } from '../auth/redirect';
import { FormError, PrimaryButton } from './fields';
import { inviteErrorMessage, useAcceptTournamentOwnerInvite, type InvitePreview } from './invites';

type Preview = Extract<InvitePreview, { kind: string }>;

const BUTTON = 'bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold';

/** A tournament hand-over link: whoever accepts becomes its organizer. */
export function TournamentLink({
  token,
  status,
  tournament: t,
  signedIn,
}: {
  token: string;
  status: Preview['status'];
  tournament: NonNullable<Preview['tournament']>;
  signedIn: boolean;
}) {
  const online = useOnline();
  const navigate = useNavigate();
  const accept = useAcceptTournamentOwnerInvite(token);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = `/tournaments/${t.id}`;
  const heading = (text: string) => (
    <div className="flex flex-col items-center gap-3 text-center">
      {t.logoPath && <img src={imageUrl(t.logoPath)} alt="" className="size-14 object-contain" />}
      <h1 className="text-xl font-bold">{text}</h1>
    </div>
  );

  if (t.isOwner) {
    return (
      <>
        {heading(`You run ${t.name}`)}
        <Link to={page} className={BUTTON}>
          Open the tournament
        </Link>
      </>
    );
  }
  if (status !== 'open') {
    return (
      <>
        {heading(
          `This link to take over ${t.name} has ${status === 'used' ? 'been used' : 'stopped working'}`,
        )}
        <p className="text-ink-muted text-center">Ask the organizer for a new one.</p>
      </>
    );
  }
  if (!signedIn) {
    return (
      <>
        {heading(`Take over ${t.name} on Cricoraa?`)}
        <p className="text-ink-muted text-center">Sign in to become its organizer.</p>
        <Link
          to="/sign-in"
          onClick={() => rememberNext(localStorage, `/join/${token}`)}
          className={BUTTON}
        >
          Sign in to take over
        </Link>
        <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
          No thanks
        </Link>
      </>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!adult) return setError('Organizers must be 18 or older.');
    setError(null);
    accept.mutate(adult, {
      onSuccess: () => void navigate(page, { replace: true }),
      onError: (e) => setError(inviteErrorMessage(e)),
    });
  };
  return (
    <>
      {heading(`Take over ${t.name}?`)}
      <form
        onSubmit={submit}
        aria-label="Take over the tournament"
        className="flex flex-col gap-4"
        noValidate
      >
        <p className="text-center">
          You’ll run {t.name}: its fixtures, results, table and scorers. Whoever sent the link will
          no longer manage it.
        </p>
        {t.teams.length > 0 && (
          <p className="text-center">These teams become yours too: {t.teams.join(', ')}.</p>
        )}
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            className="mt-1"
          />
          <span>I’m 18 or older</span>
        </label>
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={!online || accept.isPending}>
          {accept.isPending ? 'Taking over…' : `Take over ${t.name}`}
        </PrimaryButton>
        <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
          No thanks
        </Link>
      </form>
    </>
  );
}
