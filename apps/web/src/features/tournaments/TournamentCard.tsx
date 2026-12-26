import { Link } from 'react-router';
import { imageUrl } from '../../lib/images';
import { suggestShortName } from '../teams/team-form';
import { datesText, STATUS_LABEL } from './labels';

/** What a card shows: the user's own tournaments and the public list both have it. */
type CardTournament = {
  id: string;
  name: string;
  status: string;
  starts_on: string | null;
  ends_on: string | null;
  logo_path: string | null;
  teamCount: number;
};

/**
 * A tournament in a list: name, status, teams and dates. It opens the organizer's screen unless
 * `href` says otherwise (the public page, for the public list).
 */
export function TournamentCard({
  tournament: t,
  href = `/tournaments/${t.id}`,
}: {
  tournament: CardTournament;
  href?: string;
}) {
  const dates = datesText(t.starts_on, t.ends_on);
  return (
    <Link
      to={href}
      className="bg-surface border-line border-l-brand rounded-card flex h-full items-center gap-3 border border-l-4 p-4"
    >
      {t.logo_path ? (
        <img
          src={imageUrl(t.logo_path)}
          alt=""
          loading="lazy"
          className="size-11 shrink-0 object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="bg-accent text-accent-ink cut font-display flex size-11 shrink-0 items-center justify-center font-extrabold"
        >
          {suggestShortName(t.name).slice(0, 2)}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="font-display truncate text-lg font-bold uppercase">{t.name}</span>
        <span className="text-ink-muted text-sm">
          {STATUS_LABEL[t.status]} · {t.teamCount} {t.teamCount === 1 ? 'team' : 'teams'}
          {dates && ` · ${dates}`}
        </span>
      </span>
    </Link>
  );
}
