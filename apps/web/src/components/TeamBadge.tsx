import { useState } from 'react';
import { suggestShortName } from '../features/teams/team-form';
import { imageUrl } from '../lib/images';

export type TeamLook = {
  name: string;
  short_name?: string | null;
  logo_path?: string | null;
  colour?: string | null;
};

const SIZES = {
  sm: 'size-7 text-[0.6rem] border-2',
  lg: 'size-16 text-lg border-4',
};

/**
 * The team's logo, or its initials when it has none (or the logo can't load, e.g. offline).
 * Hidden from screen readers: the team's name is always next to it. The team colour is data, so
 * it is only a ring; the initials keep the theme's readable colours.
 */
export function TeamBadge({
  team,
  size = 'sm',
}: {
  team: TeamLook | undefined;
  size?: keyof typeof SIZES;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = team?.logo_path && team.logo_path !== failed ? team.logo_path : null;
  return (
    <span
      aria-hidden
      className={`bg-surface-muted text-ink border-line inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold ${SIZES[size]}`}
      style={team?.colour ? { borderColor: team.colour } : undefined}
    >
      {logo ? (
        <img
          src={imageUrl(logo)}
          alt=""
          loading="lazy"
          onError={() => setFailed(logo)}
          className="size-full object-contain"
        />
      ) : (
        (team?.short_name || suggestShortName(team?.name ?? '')).slice(0, 3)
      )}
    </span>
  );
}
