import { Link } from 'react-router';
import { imageUrl } from '../../lib/images';
import type { useMyTournaments } from './api';
import { suggestShortName } from '../teams/team-form';
import { datesText, STATUS_LABEL } from './labels';

type MyTournament = NonNullable<ReturnType<typeof useMyTournaments>['data']>[number];

/** One of the user's tournaments in a list: name, status, teams and dates. */
export function TournamentCard({ tournament: t }: { tournament: MyTournament }) {
  const dates = datesText(t.starts_on, t.ends_on);
  return (
    <Link
      to={`/tournaments/${t.id}`}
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
