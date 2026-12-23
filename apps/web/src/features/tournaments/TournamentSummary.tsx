import { rateMinimums, suggestAwards } from '@cricoraa/engine';
import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { PageNotAvailable } from '../../components/PageNotAvailable';
import { PublicFooter } from '../../components/PublicFooter';
import { PAGE } from '../../components/page';
import { TeamBadge } from '../../components/TeamBadge';
import { ImageShareSheet } from '../../components/ImageShareSheet';
import { useFixtures, usePublicTournament, type TournamentDetails } from './api';
import { champion } from './bracket';
import { datesText } from './labels';
import { awardRows, cardData } from './leaderboards';
import { PointsTables } from './PointsTable';
import { Awards, Leaderboards, Records, useStatsNames } from './StatsTab';
import { useAwards, useTournamentStats } from './stats-api';
import { groupTables } from './table';
import { tournamentCardPng } from './tournament-card';

const CHIP =
  'bg-accent text-accent-ink font-display self-start px-2 py-0.5 text-sm font-bold tracking-wider uppercase';

/** After the tournament: champions, awards, final table, top 5 of each board and the records. */
export function TournamentSummary() {
  const { slug = '' } = useParams();
  const tournament = usePublicTournament(slug);
  if (tournament.isPending) {
    return <p className="text-ink-muted mx-auto max-w-md p-6">Loading the summary…</p>;
  }
  if (tournament.data === null) return <PageNotAvailable />;
  if (!tournament.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">Couldn’t load this tournament</h1>
        <Link to="/" className="text-brand font-semibold">
          Go to Cricoraa
        </Link>
      </main>
    );
  }
  return <Summary tournament={tournament.data} />;
}

function Summary({ tournament: t }: { tournament: TournamentDetails }) {
  const fixtures = useFixtures(t.id);
  const list = useMemo(() => fixtures.data ?? [], [fixtures.data]);
  const tables = useMemo(() => groupTables(t, list), [t, list]);
  const stats = useTournamentStats(t, list, fixtures.isSuccess);
  const saved = useAwards(t.id);
  const names = useStatsNames(t, stats.data);
  const [sharing, setSharing] = useState(false);
  const minimums = rateMinimums(t.rules, t.playing_conditions);
  const ballsPerOver = t.playing_conditions.ballsPerOver;
  const winner = t.teams.find((team) => team.id === champion(t, list, tables));
  const players = useMemo(() => stats.data?.players ?? [], [stats.data]);
  const details = [datesText(t.starts_on, t.ends_on), t.ground].filter(Boolean).join(' · ');

  const card = useMemo(
    () =>
      cardData({
        name: t.name,
        details: details || null,
        champion: winner?.name ?? null,
        awards: awardRows(
          players.length > 0 ? suggestAwards(players, minimums, ballsPerOver) : null,
          saved.data ?? [],
        ),
        players,
        playerName: names.playerName,
        teamOf: names.teamOf,
      }),
    [t.name, details, winner, players, minimums, ballsPerOver, saved.data, names],
  );
  const makePng = useCallback(() => tournamentCardPng(card), [card]);

  return (
    <main className={`${PAGE} min-h-dvh`}>
      <Link to={`/t/${t.slug}`} className="text-brand self-start text-sm font-semibold">
        ← {t.name}
      </Link>
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-wrap items-center gap-4 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        {winner && (
          <span className="relative">
            <TeamBadge team={winner} size="lg" />
          </span>
        )}
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
          {/* The page's heading is always "<name>: summary"; the champions get the big line. */}
          {winner ? (
            <>
              <h1 className={CHIP}>{t.name}: summary</h1>
              <p className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
                <span className="sr-only">Champions: </span>
                {winner.name}
              </p>
            </>
          ) : (
            <>
              <p aria-hidden="true" className={CHIP}>
                Summary
              </p>
              <h1
                aria-label={`${t.name}: summary`}
                className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase"
              >
                {t.name}
              </h1>
            </>
          )}
          <p className="text-panel-muted text-sm">
            {[winner && 'Champions', details].filter(Boolean).join(' · ')}
          </p>
          {t.status !== 'completed' && (
            <p className="text-panel-muted text-sm">
              Still being played: this is the story so far.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSharing(true)}
          disabled={!stats.data && stats.fetchStatus !== 'idle'}
          className="bg-accent text-accent-ink cut font-display relative w-full px-4 py-2 text-lg font-bold tracking-wide uppercase disabled:opacity-60 md:w-auto"
        >
          Share summary card
        </button>
      </header>
      {sharing && (
        <ImageShareSheet
          title="Tournament summary card"
          alt={[t.name, winner && `Champions: ${winner.name}`].filter(Boolean).join('. ')}
          fileName={`${t.slug}-cricoraa.png`}
          shareText={winner ? `${t.name}: ${winner.name} are the champions` : t.name}
          what="tournamentCard"
          makePng={makePng}
          onClose={() => setSharing(false)}
        />
      )}
      <Awards tournament={t} players={players} minimums={minimums} canEdit={false} names={names} />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          {tables.length > 0 && (
            <section aria-label="Final table" className="flex flex-col gap-2">
              <h2 className="text-lg font-bold">{tables.length > 1 ? 'Tables' : 'Table'}</h2>
              <PointsTables tournament={t} tables={tables} canEdit={false} />
            </section>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {stats.isError ? (
            <p role="alert" className="text-wicket">
              Couldn’t load the stats. Check your connection.
            </p>
          ) : stats.data && players.length > 0 ? (
            <>
              <Leaderboards
                players={players}
                minimums={minimums}
                ballsPerOver={ballsPerOver}
                names={names}
                limit={5}
              />
              <Records stats={stats.data} ballsPerOver={ballsPerOver} names={names} />
            </>
          ) : (
            stats.fetchStatus !== 'idle' && <p className="text-ink-muted">Adding up every ball…</p>
          )}
        </div>
      </div>
      <PublicFooter>Run on</PublicFooter>
    </main>
  );
}
