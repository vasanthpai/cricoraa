import { formatNrr } from '@cricoraa/engine';
import { useMemo } from 'react';
import { TeamBadge } from '../../components/TeamBadge';
import type { MatchDetails } from '../matches/api';
import { useFixtures, useFixtureUpdates, type TournamentDetails } from '../tournaments/api';
import { groupTables } from '../tournaments/table';
import { tableFor } from './overlay';
import { Notice, Panel } from './overlay-parts';
import { useOverlayTournament } from './use-overlay-tournament';

/**
 * The points table as a scene of its own (`?show=table`), for the streamer to cut to between
 * innings or after the match. It follows the results as they come in.
 */
export function TableScene({ match }: { match: MatchDetails }) {
  const tournament = useOverlayTournament(match.tournament_id);
  if (!match.tournament_id) {
    return <Notice>This is a quick match, so it has no points table.</Notice>;
  }
  if (!tournament.data) return null;
  return <Table tournament={tournament.data} match={match} />;
}

function Table({ tournament: t, match }: { tournament: TournamentDetails; match: MatchDetails }) {
  const fixtures = useFixtures(t.id);
  const list = useMemo(() => fixtures.data ?? [], [fixtures.data]);
  useFixtureUpdates(t.id, list);
  const table = useMemo(() => {
    const own = list.find((f) => f.id === match.id);
    return own ? tableFor(groupTables(t, list), own) : null;
  }, [t, list, match.id]);

  if (!fixtures.data) return null;
  if (!table || table.rows.length === 0) {
    return <Notice>{t.name} has no points table for this match yet.</Notice>;
  }
  const several = t.stages.flatMap((s) => s.groups).length > 1;
  const playing = [match.home.id, match.away.id];
  const cell = 'px-3 py-2.5 text-right tabular-nums';
  return (
    <Panel label={t.name} heading={several ? `${table.name} · Points table` : 'Points table'}>
      <table className="bg-panel w-full text-2xl font-semibold">
        <thead className="font-display text-panel-muted text-xl uppercase">
          <tr>
            <th scope="col" className="py-3 pr-3 pl-9 text-left font-semibold">
              <span className="sr-only">Place</span>#
            </th>
            <th scope="col" className="px-3 py-3 text-left font-semibold">
              Team
            </th>
            <th scope="col" className={cell}>
              P
            </th>
            <th scope="col" className={cell}>
              W
            </th>
            <th scope="col" className={cell}>
              L
            </th>
            <th scope="col" className={cell}>
              NRR
            </th>
            <th scope="col" className={`${cell} pr-9`}>
              Pts
            </th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => {
            const team = t.teams.find((x) => x.id === row.teamId);
            // The two teams on the field stand out: viewers look for them first.
            const now = playing.includes(row.teamId);
            return (
              <tr
                key={row.teamId}
                className={`border-panel-row border-t ${now ? 'bg-panel-row' : ''}`}
              >
                <td
                  className={`font-display border-l-8 py-2.5 pr-3 pl-7 font-bold ${
                    now ? 'border-l-accent text-accent' : 'border-l-transparent'
                  }`}
                >
                  {row.position}
                </td>
                <th
                  scope="row"
                  className={`px-3 py-2.5 text-left ${now ? 'font-bold' : 'font-semibold'}`}
                >
                  <span className="flex items-center gap-3">
                    <TeamBadge team={team} />
                    {team?.name ?? 'Team'}
                  </span>
                </th>
                <td className={cell}>{row.played}</td>
                <td className={cell}>{row.won}</td>
                <td className={cell}>{row.lost}</td>
                <td className={cell}>{formatNrr(row.nrr)}</td>
                <td className={`${cell} font-display pr-9 text-3xl font-bold`}>{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
