import { rateMinimums, suggestAwards } from '@cricoraa/engine';
import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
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

/** After the tournament: champions, awards, final table, top 5 of each board and the records. */
export function TournamentSummary() {
  const { slug = '' } = useParams();
  const tournament = usePublicTournament(slug);
  if (tournament.isPending) {
    return <p className="text-ink-muted mx-auto max-w-md p-6">Loading the summary…</p>;
  }
  if (!tournament.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">
          {tournament.isError ? 'Couldn’t load this tournament' : 'This tournament isn’t public'}
        </h1>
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
      <header className="flex flex-col gap-1">
        <Link to={`/t/${t.slug}`} className="text-brand text-sm font-semibold">
          ← {t.name}
        </Link>
        <h1 className="text-2xl font-bold">{t.name}: summary</h1>
        {details && <p className="text-ink-muted text-sm">{details}</p>}
        {t.status !== 'completed' && (
          <p className="text-ink-muted text-sm">Still being played: this is the story so far.</p>
        )}
      </header>
      {winner && (
        <div className="bg-surface border-line rounded-card flex items-center justify-center gap-3 border p-4">
          <TeamBadge team={winner} size="lg" />
          <p>
            Champions: <strong className="text-score text-lg">{winner.name}</strong>
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={() => setSharing(true)}
        disabled={!stats.data && stats.fetchStatus !== 'idle'}
        className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold disabled:opacity-60 lg:self-start"
      >
        Share summary card
      </button>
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
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <Awards
            tournament={t}
            players={players}
            minimums={minimums}
            canEdit={false}
            names={names}
          />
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
      <p className="text-ink-muted text-center text-xs">
        Run on{' '}
        <Link to="/" className="text-brand font-semibold">
          Cricoraa
        </Link>
      </p>
    </main>
  );
}
