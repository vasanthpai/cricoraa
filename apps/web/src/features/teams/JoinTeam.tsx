import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { TeamBadge } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { rememberNext } from '../auth/redirect';
import { FormError, PrimaryButton, SelectField, TextField } from './fields';
import { inviteErrorMessage, useAcceptSquadInvite, useInvitePreview } from './invites';
import { PLAYER_NAME_MAX, PLAYER_ROLES } from './team-form';

/** `/join/<token>`: public, so the team's name shows before signing in. */
export function JoinTeam() {
  const { token = '' } = useParams();
  const auth = useAuth();
  const userId = auth.status === 'signedIn' ? auth.user.id : null;
  const preview = useInvitePreview(token, userId);

  if (auth.status === 'loading' || preview.isPending) {
    return <Shell>{<p className="text-ink-muted">Loading…</p>}</Shell>;
  }
  if (!preview.data) {
    return (
      <Shell>
        <p role="alert" className="text-wicket">
          Couldn’t open this link. Check your connection and try again.
        </p>
      </Shell>
    );
  }
  const data = preview.data;
  if (data.status === 'unknown') {
    return (
      <Shell>
        <h1 className="text-xl font-bold">This link doesn’t work</h1>
        <p className="text-ink-muted">Check it was copied whole, or ask the team for a new one.</p>
      </Shell>
    );
  }
  const team = {
    name: data.team.name,
    short_name: data.team.shortName,
    logo_path: data.team.logoPath,
    colour: data.team.colour,
  };
  const header = (title: string) => (
    <div className="flex flex-col items-center gap-3 text-center">
      <TeamBadge team={team} size="lg" />
      <h1 className="text-xl font-bold">{title}</h1>
    </div>
  );

  if (data.status !== 'open') {
    return (
      <Shell>
        {header(`This link to join ${data.team.name} has stopped working`)}
        <p className="text-ink-muted text-center">Ask the team for a new one.</p>
      </Shell>
    );
  }
  if (!userId) {
    return (
      <Shell>
        {header(`Join ${data.team.name} on Cricoraa?`)}
        <p className="text-ink-muted text-center">
          Sign in to join the squad. Your runs and wickets then follow you from match to match.
        </p>
        <Link
          to="/sign-in"
          onClick={() => rememberNext(localStorage, `/join/${token}`)}
          className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
        >
          Sign in to join
        </Link>
        <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
          No thanks
        </Link>
      </Shell>
    );
  }
  if (data.alreadyIn) {
    return (
      <Shell>
        {header(`You’re in the ${data.team.name} squad`)}
        <Link
          to={`/teams/${data.team.id}`}
          className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
        >
          Open the team
        </Link>
      </Shell>
    );
  }
  const fullName = auth.status === 'signedIn' ? auth.user.user_metadata.full_name : undefined;
  return (
    <Shell>
      {header(`Join ${data.team.name}?`)}
      <JoinForm
        token={token}
        teamId={data.team.id}
        teamName={data.team.name}
        unclaimed={data.unclaimed}
        myPlayer={data.myPlayer}
        suggestedName={typeof fullName === 'string' ? fullName : ''}
      />
    </Shell>
  );
}

const NONE = 'none';

function JoinForm({
  token,
  teamId,
  teamName,
  unclaimed,
  myPlayer,
  suggestedName,
}: {
  token: string;
  teamId: string;
  teamName: string;
  unclaimed: { id: string; name: string; nickname: string | null }[];
  myPlayer: { id: string; name: string } | null;
  suggestedName: string;
}) {
  const online = useOnline();
  const navigate = useNavigate();
  const accept = useAcceptSquadInvite(token);
  // With names to claim, the player must choose: joining as a second "Asha" splits her stats.
  const [choice, setChoice] = useState<string | null>(unclaimed.length === 0 ? NONE : null);
  const [name, setName] = useState(suggestedName);
  const [role, setRole] = useState('');
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsProfile = choice === NONE && !myPlayer;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (choice === null) return setError('Pick your name, or “None of these”.');
    if (needsProfile && !name.trim()) return setError('Enter your name.');
    if (needsProfile && name.trim().length > PLAYER_NAME_MAX) {
      return setError(`Name: ${PLAYER_NAME_MAX} characters at most.`);
    }
    if (!adult) return setError('Accounts are for players aged 18 or over.');
    setError(null);
    accept.mutate(
      {
        adult,
        ...(choice === NONE ? {} : { playerId: choice }),
        ...(needsProfile ? { name: name.trim(), ...(role ? { role } : {}) } : {}),
      },
      {
        onSuccess: () => void navigate(`/teams/${teamId}`, { replace: true }),
        onError: (e) => setError(inviteErrorMessage(e)),
      },
    );
  };

  return (
    <form onSubmit={submit} aria-label="Join the team" className="flex flex-col gap-4" noValidate>
      {unclaimed.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold">Are you one of these?</legend>
          <p className="text-ink-muted -mt-1 text-sm">
            {teamName} already added these players. Pick yours to keep the matches you’ve played.
          </p>
          {[...unclaimed, { id: NONE, name: 'None of these', nickname: null }].map((option) => (
            <label
              key={option.id}
              className="bg-surface border-line rounded-card flex items-center gap-3 border p-3"
            >
              <input
                type="radio"
                name="who"
                value={option.id}
                checked={choice === option.id}
                onChange={() => setChoice(option.id)}
              />
              <span>
                {option.name}
                {option.nickname && (
                  <span className="text-ink-muted ml-2">“{option.nickname}”</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {choice === NONE && myPlayer && (
        <p className="text-sm">
          You’ll join as <span className="font-semibold">{myPlayer.name}</span>, with your stats
          from other teams.
        </p>
      )}
      {needsProfile && (
        <>
          <TextField
            label="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
          <SelectField
            label="You play as"
            empty="Choose later"
            options={PLAYER_ROLES}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </>
      )}
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={adult}
          onChange={(e) => setAdult(e.target.checked)}
          className="mt-1"
        />
        <span>
          I’m 18 or older
          <span className="text-ink-muted block text-sm">
            Under 18? Ask the team to add you by name instead.
          </span>
        </span>
      </label>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || accept.isPending}>
        {accept.isPending ? 'Joining…' : `Join ${teamName}`}
      </PrimaryButton>
      <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
        No thanks
      </Link>
    </form>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex max-w-md flex-col gap-5 p-6">{children}</main>;
}
