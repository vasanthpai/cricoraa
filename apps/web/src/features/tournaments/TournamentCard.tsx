import { Link } from 'react-router';
import { imageUrl } from '../../lib/images';
import type { useMyTournaments } from './api';
import { datesText, STATUS_LABEL } from './labels';

type MyTournament = NonNullable<ReturnType<typeof useMyTournaments>['data']>[number];

/** One of the user's tournaments in a list: name, status, teams and dates. */
export function TournamentCard({ tournament: t }: { tournament: MyTournament }) {
  return (
    <Link
      to={`/tournaments/${t.id}`}
      className="bg-surface border-line rounded-card flex h-full flex-col gap-1 border p-4"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-3 font-semibold">
          {t.logo_path && (
            <img
              src={imageUrl(t.logo_path)}
              alt=""
              loading="lazy"
              className="size-8 shrink-0 object-contain"
            />
          )}
          {t.name}
        </span>
        <span className="text-ink-muted text-sm">{STATUS_LABEL[t.status]}</span>
      </span>
      <span className="text-ink-muted text-sm">
        {t.teamCount} {t.teamCount === 1 ? 'team' : 'teams'}
        {datesText(t.starts_on, t.ends_on) && ` · ${datesText(t.starts_on, t.ends_on)}`}
      </span>
    </Link>
  );
}
