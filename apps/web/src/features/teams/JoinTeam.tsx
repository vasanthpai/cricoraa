import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { TeamBadge } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { rememberNext } from '../auth/redirect';
import { FormError, PrimaryButton, SelectField, TextField } from './fields';
import {
  inviteErrorMessage,
  useAcceptOwnerInvite,
  useAcceptScorerInvite,
  useAcceptSquadInvite,
  useInvitePreview,
  type InvitePreview,
} from './invites';
import { PLAYER_NAME_MAX, PLAYER_ROLES } from './team-form';
import { TournamentLink } from './TournamentLink';

/**
 * `/join/<token>`: public, so the team's name shows before signing in. A squad link joins the
 * squad; a hand-over link makes the signed-in person the team's owner.
 */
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
  if (data.tournament) {
    return (
      <Shell>
        <TournamentLink
          token={token}
          status={data.status}
          tournament={data.tournament}
          signedIn={userId !== null}
        />
      </Shell>
    );
  }
  if (data.kind === 'scorer' || !data.team) {
    return <ScorerLink token={token} preview={data} signedIn={userId !== null} />;
  }
  const invited = data.team;
  const team = {
    name: invited.name,
    short_name: invited.shortName,
    logo_path: invited.logoPath,
    colour: invited.colour,
  };
  const handOver = data.kind === 'team_owner';
  const header = (title: string) => (
    // The invite in a broadcast-style band, like the team and tournament pages.
    <div className="bg-panel text-panel-ink p-panel rounded-card relative flex items-center gap-4 overflow-hidden">
      <span
        aria-hidden="true"
        className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-40 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
      />
      <span className="relative">
        <TeamBadge team={team} size="lg" />
      </span>
      <div className="relative flex flex-col gap-1.5">
        <span className="bg-accent text-accent-ink font-display self-start px-2.5 py-0.5 text-sm font-bold tracking-widest uppercase">
          {handOver ? 'Hand-over link' : 'Invite link'}
        </span>
        <h1 className="font-display text-3xl leading-none font-extrabold tracking-wide uppercase">
          {title}
        </h1>
      </div>
    </div>
  );

  if (data.status === 'used' || (handOver && data.isOwner)) {
    return (
      <Shell>
        {header(
          data.isOwner
            ? `You own ${invited.name}`
            : `This link to take over ${invited.name} has been used`,
        )}
        {data.isOwner && (
          <Link
            to={`/teams/${invited.id}`}
            className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-center text-lg font-bold tracking-wide uppercase"
          >
            Open the team
          </Link>
        )}
      </Shell>
    );
  }
  if (data.status !== 'open') {
    return (
      <Shell>
        {header(
          handOver
            ? `This link to take over ${invited.name} has stopped working`
            : `This link to join ${invited.name} has stopped working`,
        )}
        <p className="text-ink-muted text-center">
          Ask the {handOver ? 'owner' : 'team'} for a new one.
        </p>
      </Shell>
    );
  }
  if (!userId) {
    return (
      <Shell>
        {header(
          handOver ? `Take over ${invited.name} on Cricoraa?` : `Join ${invited.name} on Cricoraa?`,
        )}
        <p className="text-ink-muted text-center">
          {handOver
            ? 'Sign in to become the team’s owner.'
            : 'Sign in to join the squad. Your runs and wickets then follow you from match to match.'}
        </p>
        <Link
          to="/sign-in"
          onClick={() => rememberNext(localStorage, `/join/${token}`)}
          className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-center text-lg font-bold tracking-wide uppercase"
        >
          {handOver ? 'Sign in to take over' : 'Sign in to join'}
        </Link>
        <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
          No thanks
        </Link>
      </Shell>
    );
  }
  if (handOver) {
    return (
      <Shell>
        {header(`Take over ${invited.name}?`)}
        <TakeOverForm token={token} teamId={invited.id} teamName={invited.name} />
      </Shell>
    );
  }
  if (data.alreadyIn) {
    return (
      <Shell>
        {header(`You’re in the ${invited.name} squad`)}
        <Link
          to={`/teams/${invited.id}`}
          className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-center text-lg font-bold tracking-wide uppercase"
        >
          Open the team
        </Link>
      </Shell>
    );
  }
  const fullName = auth.status === 'signedIn' ? auth.user.user_metadata.full_name : undefined;
  return (
    <Shell>
      {header(`Join ${invited.name}?`)}
      <JoinForm
        token={token}
        teamId={invited.id}
        teamName={invited.name}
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
          <legend className="font-display mb-2 text-xl font-bold uppercase">
            Are you one of these?
          </legend>
          <p className="text-ink-muted -mt-1 text-sm">
            {teamName} already added these players. Pick yours to keep the matches you’ve played.
          </p>
          {[...unclaimed, { id: NONE, name: 'None of these', nickname: null }].map((option) => (
            <label
              key={option.id}
              // The picked player is outlined and marked, like the mockup's choice cards.
              className="bg-surface border-line rounded-card has-checked:border-brand flex items-center gap-3 border-2 p-3 font-semibold has-checked:border-l-[6px]"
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

function TakeOverForm({
  token,
  teamId,
  teamName,
}: {
  token: string;
  teamId: string;
  teamName: string;
}) {
  const online = useOnline();
  const navigate = useNavigate();
  const accept = useAcceptOwnerInvite(token);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!adult) return setError('Team owners must be 18 or older.');
    setError(null);
    accept.mutate(adult, {
      onSuccess: () => void navigate(`/teams/${teamId}`, { replace: true }),
      onError: (e) => setError(inviteErrorMessage(e)),
    });
  };
  return (
    <form
      onSubmit={submit}
      aria-label="Take over the team"
      className="flex flex-col gap-4"
      noValidate
    >
      <p className="text-center">
        You’ll own {teamName}: you choose its captain, keep its squad and details, and can hand it
        on. Whoever sent the link will no longer manage it.
      </p>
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
        {accept.isPending ? 'Taking over…' : `Take over ${teamName}`}
      </PrimaryButton>
      <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
        No thanks
      </Link>
    </form>
  );
}

/** A scorer link: score one fixture of a tournament. */
function ScorerLink({
  token,
  preview,
  signedIn,
}: {
  token: string;
  preview: Extract<InvitePreview, { kind: string }>;
  signedIn: boolean;
}) {
  const online = useOnline();
  const navigate = useNavigate();
  const accept = useAcceptScorerInvite(token);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const match = preview.match;
  if (!match) {
    return (
      <Shell>
        <h1 className="text-xl font-bold">This link doesn’t work</h1>
      </Shell>
    );
  }
  const title = `${match.home} v ${match.away}`;
  // Before the toss the scorer picks the XIs; after it, they go straight to the match.
  const next = (started: boolean) =>
    started
      ? `/matches/${match.id}`
      : `/tournaments/${match.tournamentId}/fixtures/${match.id}/start`;
  const heading = (text: string) => (
    <div className="flex flex-col items-center gap-1 text-center">
      <p className="text-ink-muted text-sm">{match.tournament}</p>
      <h1 className="text-xl font-bold">{text}</h1>
    </div>
  );

  if (match.isScorer) {
    return (
      <Shell>
        {heading(`You’re scoring ${title}`)}
        <Link
          to={next(match.started)}
          className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-center text-lg font-bold tracking-wide uppercase"
        >
          {match.started ? 'Open the match' : 'Start the match'}
        </Link>
      </Shell>
    );
  }
  if (preview.status !== 'open') {
    return (
      <Shell>
        {heading(
          preview.status === 'used'
            ? `This link to score ${title} has been used`
            : `This link to score ${title} has stopped working`,
        )}
        <p className="text-ink-muted text-center">Ask the organizer for a new one.</p>
      </Shell>
    );
  }
  if (!signedIn) {
    return (
      <Shell>
        {heading(`Score ${title}?`)}
        <p className="text-ink-muted text-center">
          The organizer asked you to score this match. Sign in to start it and score it.
        </p>
        <Link
          to="/sign-in"
          onClick={() => rememberNext(localStorage, `/join/${token}`)}
          className="bg-brand text-brand-ink rounded-button cut font-display px-4 py-3 text-center text-lg font-bold tracking-wide uppercase"
        >
          Sign in to score
        </Link>
      </Shell>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!adult) return setError('Scorers must be 18 or older.');
    setError(null);
    accept.mutate(adult, {
      onSuccess: () => void navigate(next(match.started), { replace: true }),
      onError: (e) => setError(inviteErrorMessage(e)),
    });
  };
  return (
    <Shell>
      {heading(`Score ${title}?`)}
      <form
        onSubmit={submit}
        aria-label="Score the match"
        className="flex flex-col gap-4"
        noValidate
      >
        <p className="text-center">
          You’ll toss, pick the XIs and score this match on your phone. Nothing else in the
          tournament changes for you.
        </p>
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
          {accept.isPending ? 'Accepting…' : 'Score this match'}
        </PrimaryButton>
        <Link to="/" className="text-ink-muted text-center text-sm font-semibold">
          No thanks
        </Link>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex max-w-md flex-col gap-5 p-6">{children}</main>;
}
