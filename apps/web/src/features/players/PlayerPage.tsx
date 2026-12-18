import { Link, useParams } from 'react-router';
import { PAGE } from '../../components/page';
import { TeamBadge } from '../../components/TeamBadge';
import { playerDetailsText } from '../teams/team-form';
import { usePlayerPage } from './api';
import {
  battingFigures,
  bowlingFigures,
  careerBallsPerOver,
  fieldingFigures,
  formText,
  noFiguresText,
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
  const details = playerDetailsText(player);
  const ballsPerOver = careerBallsPerOver(appearances);
  const batting = career && battingFigures(career);
  const bowling = career && bowlingFigures(career, ballsPerOver);
  const fielding = career && fieldingFigures(career);

  return (
    <main className={`${PAGE} min-h-dvh`}>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{player.name}</h1>
        {player.nickname && <p className="text-ink-muted">“{player.nickname}”</p>}
        {details && <p>{details}</p>}
      </header>

      {teams.length > 0 && (
        <section aria-label="Teams" className="flex flex-col gap-2">
          <h2 className="font-semibold">Teams</h2>
          <ul className="flex flex-wrap gap-3">
            {teams.map((team) => (
              <li key={team.id} className="flex items-center gap-2">
                <TeamBadge team={team} size="sm" />
                <span>
                  {team.name}
                  {team.isCaptain && <span className="text-ink-muted text-sm"> (captain)</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!career ? (
        <p className="text-ink-muted">{noFiguresText(namedIn)}</p>
      ) : (
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
          <div className="flex flex-col gap-5">
            {batting && <FigureTable title="Batting" figures={batting} />}
            {bowling && <FigureTable title="Bowling" figures={bowling} />}
            {fielding && <FigureTable title="Fielding" figures={fielding} />}
          </div>
          <div className="flex flex-col gap-5">
            <section aria-label="Recent form" className="flex flex-col gap-2">
              <h2 className="font-semibold">Recent form</h2>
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

      <p className="text-ink-muted text-center text-xs">
        Figures from the matches you can see on{' '}
        <Link to="/" className="text-brand font-semibold">
          Cricoraa
        </Link>
      </p>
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
            <dt className="text-ink-muted text-xs">{f.label}</dt>
            <dd className="font-score text-lg tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
