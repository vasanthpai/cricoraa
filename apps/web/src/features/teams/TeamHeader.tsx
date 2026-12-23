import { useState, type FormEvent } from 'react';
import { ImageField } from '../../components/ImageField';
import { TeamBadge } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import {
  saveErrorMessage,
  useSaveTeamLogo,
  useTeamContact,
  useUpdateTeam,
  type TeamWithSquad,
} from './api';
import { FormError, PrimaryButton, SelectField, TextField } from './fields';
import {
  CONTACT_NAME_MAX,
  FIRST_COLOUR,
  GROUND_MAX,
  SHORT_NAME_MAX,
  validateContact,
  validateTeam,
  type Contact,
} from './team-form';

/**
 * The team's logo, name and details. Its managers (owner and captain) also see its contact and
 * edit it all; only the owner chooses the captain.
 */
export function TeamHeader({
  team,
  canEdit,
  isOwner,
  role,
}: {
  team: TeamWithSquad;
  canEdit: boolean;
  isOwner: boolean;
  /** "You own this team", "You captain this team", or nothing. */
  role: string | null;
}) {
  const online = useOnline();
  const contact = useTeamContact(team.id, canEdit);
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <EditTeam
        team={team}
        contact={contact.data}
        isOwner={isOwner}
        onClose={() => setEditing(false)}
      />
    );
  }
  const { name, phone } = contact.data ?? { name: null, phone: null };
  return (
    <header className="flex flex-col gap-3">
      <div className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-wrap items-center gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <span className="relative">
          <TeamBadge team={team} size="lg" />
        </span>
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
          {role && (
            <p className="bg-accent text-accent-ink font-display self-start px-2 py-0.5 text-xs font-bold tracking-wider uppercase">
              {role}
            </p>
          )}
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase">
            {team.name}
            {team.short_name && (
              <span className="text-panel-muted ml-3 text-xl">{team.short_name}</span>
            )}
          </h1>
          <p className="text-panel-muted text-sm">{teamFacts(team)}</p>
        </div>
        {canEdit && (
          <div className="relative flex flex-wrap gap-3">
            <a
              href="#invite-players"
              className="bg-accent text-accent-ink cut font-display px-4 py-2 font-bold tracking-wide uppercase"
            >
              Invite players
            </a>
            <button
              type="button"
              onClick={() => setEditing(true)}
              // Opened before the contact arrives, the form would show it as empty.
              disabled={!online || contact.isPending}
              className="border-panel-ink font-display border-2 px-4 py-1.5 font-bold tracking-wide uppercase disabled:opacity-60"
            >
              Edit team
            </button>
          </div>
        )}
      </div>
      {canEdit && (name || phone) && (
        <p className="bg-surface-muted rounded-card px-4 py-3 text-sm">
          Contact: {name}
          {name && phone && ' · '}
          {phone && (
            <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className="text-brand font-semibold">
              {phone}
            </a>
          )}
          <span className="text-ink-muted block">Only you can see this.</span>
        </p>
      )}
    </header>
  );
}

/** "12 players · captain Ravi Kumar · Ward 5 ground". */
function teamFacts(team: TeamWithSquad): string {
  const size = team.squad.length;
  const captain = team.squad.find((player) => player.id === team.captainId);
  return [
    `${size} ${size === 1 ? 'player' : 'players'}`,
    captain && `captain ${captain.name}`,
    team.home_ground,
  ]
    .filter(Boolean)
    .join(' · ');
}

function EditTeam({
  team,
  contact,
  isOwner,
  onClose,
}: {
  team: TeamWithSquad;
  isOwner: boolean;
  /** Undefined when it couldn't be loaded: it is then neither shown nor saved. */
  contact: Contact | undefined;
  onClose: () => void;
}) {
  const online = useOnline();
  const updateTeam = useUpdateTeam(team.id);
  const saveLogo = useSaveTeamLogo(team);
  const [name, setName] = useState(team.name);
  const [shortName, setShortName] = useState(team.short_name ?? '');
  const [colour, setColour] = useState(team.colour);
  const [homeGround, setHomeGround] = useState(team.home_ground ?? '');
  const [captainId, setCaptainId] = useState(team.captainId ?? '');
  const [contactName, setContactName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const valid = validateTeam({ name, shortName });
    if (!valid.ok) return setError(valid.error);
    const validContact = validateContact({ name: contactName, phone });
    if (!validContact.ok) return setError(validContact.error);
    setError(null);
    updateTeam.mutate(
      {
        team: { ...valid.value, colour, home_ground: homeGround.trim() || null },
        captainId: isOwner ? captainId || null : undefined,
        contact: contact && validContact.value,
      },
      { onSuccess: onClose, onError: () => setError(saveErrorMessage()) },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <ImageField
        label="Logo"
        hint="A square picture works best. Without one, the team’s initials are shown."
        hasImage={team.logo_path !== null}
        onSave={(file) => saveLogo.mutateAsync(file)}
      >
        <TeamBadge team={{ ...team, colour }} size="lg" />
      </ImageField>
      <form onSubmit={submit} aria-label="Edit team" className="flex flex-col gap-3" noValidate>
        <TextField label="Team name" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField
          label="Short name"
          value={shortName}
          onChange={(e) => setShortName(e.target.value.toUpperCase())}
          maxLength={SHORT_NAME_MAX}
        />
        <div className="flex items-end gap-4">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Team colour
            <input
              type="color"
              value={colour ?? FIRST_COLOUR}
              onChange={(e) => setColour(e.target.value)}
              className="bg-surface border-line rounded-button h-12 w-20 border p-1"
            />
          </label>
          {colour ? (
            <button
              type="button"
              onClick={() => setColour(null)}
              className="text-ink-muted py-3 font-semibold"
            >
              No colour
            </button>
          ) : (
            <span className="text-ink-muted py-3 text-sm">No colour yet</span>
          )}
        </div>
        <TextField
          label="Home ground or area"
          value={homeGround}
          onChange={(e) => setHomeGround(e.target.value)}
          maxLength={GROUND_MAX}
          autoComplete="off"
        />
        {isOwner && (
          <SelectField
            label="Captain"
            empty={team.squad.length === 0 ? 'Add players first' : 'Not chosen'}
            options={Object.fromEntries(team.squad.map((player) => [player.id, player.name]))}
            value={captainId}
            onChange={(e) => setCaptainId(e.target.value)}
          />
        )}
        {isOwner && (
          <p className="text-ink-muted -mt-1 text-sm">
            Once the captain joins with the invite link, they can manage the team with you: squad,
            details, contact and tournament squads.
          </p>
        )}
        {contact ? (
          <fieldset className="border-line rounded-card flex flex-col gap-3 border p-4">
            <legend className="px-1 text-sm font-semibold">Contact (private)</legend>
            <p className="text-ink-muted text-sm">
              Only you can see this. Ask before you save someone’s number.
            </p>
            <TextField
              label="Contact name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              maxLength={CONTACT_NAME_MAX}
              autoComplete="off"
            />
            <TextField
              label="Phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoComplete="off"
            />
          </fieldset>
        ) : (
          <p className="text-ink-muted text-sm">
            The contact couldn’t be loaded, so it stays as it is.
          </p>
        )}
        <FormError message={error} />
        <div className="flex gap-3">
          <PrimaryButton type="submit" disabled={!online || updateTeam.isPending}>
            Save
          </PrimaryButton>
          <button type="button" onClick={onClose} className="px-4 font-semibold">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
