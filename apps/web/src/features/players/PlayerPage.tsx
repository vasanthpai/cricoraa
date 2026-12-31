import { Link, useParams } from 'react-router';
import { PublicFooter } from '../../components/PublicFooter';
import { PAGE } from '../../components/page';
import { TeamBadge } from '../../components/TeamBadge';
import { PlayerCards } from '../cards/PlayerCards';
import { PLAYER_ROLES, playerDetailsText } from '../teams/team-form';
import { usePlayerPage } from './api';
import {
  battingFigures,
  bowlingFigures,
  careerBallsPerOver,
  fieldingFigures,
  formBars,
  formText,
  headlineFigures,
  noFiguresText,
  type Appearance,
  type Figure,
} from './career';

/** How many matches "Recent form" shows. */
const RECENT = 5;

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * A player's page: who they are, their teams, career figures and recent form. Public, like the
 * live match page: figures come from the matches the viewer can see.
 */
export function PlayerPage() {
  const { playerId = '' } = useParams();
  const page = usePlayerPage(playerId);

  if (page.isPending) {
    return <p className="text-ink-muted mx-auto max-w-md p-6">Loading player…</p>;
  }
  if (!page.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">
          {page.isError ? 'Couldn’t load this player' : 'Player not found'}
        </h1>
        <p className="text-ink-muted">
          {page.isError ? 'Check your connection and try again.' : 'The link may be wrong.'}
        </p>
        <Link to="/" className="text-brand font-semibold">
          Go to Cricoraa
        </Link>
      </main>
    );
  }

  const { player, teams, career, namedIn, appearances } = page.data;
  // The role has its own chip in the header.
  const details = playerDetailsText({ ...player, role: null });
  const ballsPerOver = careerBallsPerOver(appearances);
  const batting = career && battingFigures(career);
  const bowling = career && bowlingFigures(career, ballsPerOver);
  const fielding = career && fieldingFigures(career);
  const role = player.role ? PLAYER_ROLES[player.role as keyof typeof PLAYER_ROLES] : undefined;

  return (
    <main className={`${PAGE} min-h-dvh`}>
      {/* A TV-style header band in Broadcast: a slanted tile until players can add a photo. */}
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex items-center gap-4 overflow-hidden lg:gap-6">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <span
          aria-hidden="true"
          className="bg-brand text-brand-ink cut font-display relative flex h-24 w-20 shrink-0 items-center justify-center text-4xl font-extrabold lg:h-34 lg:w-30 lg:text-5xl"
        >
          {initials(player.name)}
        </span>
        <div className="relative flex min-w-0 flex-col gap-1.5">
          {role && (
            <span className="bg-accent text-accent-ink font-display self-start px-2.5 py-0.5 text-sm font-bold tracking-widest uppercase">
              {role}
            </span>
          )}
          <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
            {player.name}
          </h1>
          {player.nickname && <p className="text-panel-muted">“{player.nickname}”</p>}
          {details && <p className="text-panel-muted text-sm">{details}</p>}
          {teams.length > 0 && (
            <p className="text-sm font-semibold">{teams.map((team) => team.name).join(' · ')}</p>
          )}
        </div>
      </header>

      {career && (
        <dl aria-label="Career" className="grid grid-cols-3 gap-2">
          {headlineFigures(career).map((f) => (
            <div
              key={f.label}
              className="bg-surface border-line border-l-brand rounded-card flex flex-col-reverse gap-0.5 border border-l-4 px-3 py-2.5"
            >
              <dt className="text-ink-muted text-xs font-bold tracking-wider uppercase">
                {f.label}
              </dt>
              <dd className="font-display text-3xl leading-tight font-extrabold tabular-nums">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {!career ? (
        <>
          {teams.length > 0 && (
            <section aria-label="Teams" className="flex flex-col gap-2">
              <h2 className="font-semibold">Teams</h2>
              <p>{teams.map((team) => team.name).join(', ')}</p>
            </section>
          )}
          <p className="text-ink-muted">{noFiguresText(namedIn)}</p>
        </>
      ) : (
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
          <div className="flex flex-col gap-5">
            {teams.length > 0 && (
              <section aria-label="Teams" className="flex flex-col gap-2">
                <h2 className="font-semibold">Teams</h2>
                <ul className="bg-surface border-line rounded-card divide-line divide-y border">
                  {teams.map((team) => (
                    <li key={team.id} className="flex items-center gap-3 px-4 py-2.5">
                      <TeamBadge team={team} size="sm" />
                      <span className="font-semibold">{team.name}</span>
                      {team.isCaptain && (
                        <span className="text-ink-muted ml-auto text-sm">Captain</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {batting && <FigureTable title="Batting" figures={batting} />}
            {bowling && <FigureTable title="Bowling" figures={bowling} />}
            {fielding && <FigureTable title="Fielding" figures={fielding} />}
          </div>
          <div className="flex flex-col gap-5">
            <PlayerCards
              player={{
                name: player.name,
                initials: initials(player.name),
                details: [role, details].filter(Boolean).join(' · ') || null,
              }}
              appearances={appearances}
            />
            <section aria-label="Recent form" className="flex flex-col gap-2">
              <h2 className="font-semibold">Recent form</h2>
              <FormChart appearances={appearances.slice(0, RECENT)} />
              <ol className="bg-surface border-line rounded-card divide-line divide-y border">
                {appearances.slice(0, RECENT).map((a) => (
                  <li key={a.matchId}>
                    <Link to={`/m/${a.matchId}`} className="flex flex-col gap-0.5 px-4 py-3">
                      <span className="font-score tabular-nums">
                        {formText(a.figures, a.ballsPerOver)}
                      </span>
                      <span className="text-ink-muted text-sm">
                        v {a.opponent} · {dateText(a.playedAt)}
                        {a.tournament && ` · ${a.tournament}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
            {ballsPerOver !== 6 || appearances.some((a) => a.ballsPerOver !== 6) ? (
              <p className="text-ink-muted text-xs">
                {ballsPerOver === 6
                  ? 'Matches with different over lengths: career overs and economy count 6-ball overs.'
                  : `Overs have ${ballsPerOver} balls.`}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <PublicFooter>Figures from the matches you can see on</PublicFooter>
    </main>
  );
}

function FigureTable({ title, figures }: { title: string; figures: Figure[] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <dl className="bg-surface border-line rounded-card grid grid-cols-3 gap-x-2 gap-y-3 border p-4">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col">
            <dt className="text-ink-muted text-xs font-semibold tracking-wide uppercase">
              {f.label}
            </dt>
            <dd className="font-display text-xl font-bold tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** "RK" for Ravi Kumar, "LA" for Lalit. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0]![0]}${words.at(-1)![0]}`.toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

/**
 * Runs in the last few matches as slanted bars, newest first. The list under it says the same
 * in words, so the chart is hidden from screen readers.
 */
function FormChart({ appearances }: { appearances: Appearance[] }) {
  const bars = formBars(appearances);
  if (!bars.some((bar) => bar.label !== '–')) return null;
  return (
    <div
      aria-hidden="true"
      className="bg-surface border-line rounded-card flex h-44 items-end gap-2.5 border px-4 pt-3 pb-2"
    >
      {bars.map((bar) => (
        <div
          key={bar.matchId}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
        >
          <span className="font-display text-lg font-extrabold tabular-nums">{bar.label}</span>
          <span className="flex min-h-0 w-full flex-1 items-end">
            <span
              className="bg-brand block w-full -skew-x-[8deg]"
              style={{ height: `${Math.max(bar.height * 100, 2)}%` }}
            />
          </span>
          <span className="text-ink-muted w-full truncate text-center text-xs">
            v {bar.opponent}
          </span>
        </div>
      ))}
    </div>
  );
}
