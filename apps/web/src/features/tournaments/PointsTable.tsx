import { formatNrr, formatOvers, type StandingsRow } from '@cricoraa/engine';
import { Fragment, useState, type FormEvent } from 'react';
import { TeamBadge } from '../../components/TeamBadge';
import { useOnline } from '../../lib/use-online';
import { FormError, PrimaryButton } from '../teams/fields';
import { tournamentErrorMessage, useUpdateTournament, type TournamentDetails } from './api';
import { recordDraw, tieBreakText, withoutDraw, type GroupTable } from './table';

/** One points table per group, each place decided by a tie-breaker saying why. */
export function PointsTables({
  tournament: t,
  tables,
  canEdit,
}: {
  tournament: TournamentDetails;
  tables: GroupTable[];
  canEdit: boolean;
}) {
  if (t.teams.length === 0) return <p className="text-ink-muted">No teams yet.</p>;
  if (tables.every((table) => table.rows.length === 0)) {
    return <p className="text-ink-muted">The tables appear once the teams are in their groups.</p>;
  }
  const severalStages = new Set(tables.map((table) => table.stageName)).size > 1;
  return (
    <div className="flex flex-col gap-8">
      {tables.map((table) => (
        <PointsTable
          key={table.groupId}
          tournament={t}
          table={table}
          heading={
            tables.length === 1
              ? null
              : severalStages
                ? `${table.stageName}: ${table.name}`
                : table.name
          }
          canEdit={canEdit}
        />
      ))}
    </div>
  );
}

function PointsTable({
  tournament: t,
  table,
  heading,
  canEdit,
}: {
  tournament: TournamentDetails;
  table: GroupTable;
  heading: string | null;
  canEdit: boolean;
}) {
  const { rows } = table;
  // The top of each group goes through to the next stage: shaded, with a cut line under them.
  const stage = t.stages.find((st) => st.id === table.stageId);
  const through =
    stage?.kind === 'league' ? Math.min(stage.settings.through.perGroup, rows.length - 1) : 0;
  const name = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  // Phones are narrow: ties and no results get a column only once there are any.
  const columns: { key: keyof StandingsRow; short: string; long: string }[] = [
    { key: 'played', short: 'P', long: 'Played' },
    { key: 'won', short: 'W', long: 'Won' },
    { key: 'lost', short: 'L', long: 'Lost' },
    ...(rows.some((r) => r.tied > 0) ? [{ key: 'tied' as const, short: 'T', long: 'Tied' }] : []),
    ...(rows.some((r) => r.noResult > 0)
      ? [{ key: 'noResult' as const, short: 'NR', long: 'No result' }]
      : []),
  ];
  const head = 'px-1.5 py-2 text-right font-semibold';
  const cell = 'px-1.5 py-3 text-right tabular-nums';

  const note = (row: StandingsRow, next: StandingsRow | undefined): string | null => {
    if (!next || row.played === 0 || next.played === 0) return null;
    if (row.aboveNext) return tieBreakText(row.aboveNext, name(row.teamId), name(next.teamId));
    if (row.levelWithNext) {
      return `${name(row.teamId)} and ${name(next.teamId)} are level on everything so far.`;
    }
    return null;
  };

  return (
    <section aria-label={heading ?? 'Points table'} className="flex flex-col gap-3">
      {heading && <h2 className="text-lg font-bold">{heading}</h2>}
      <div className="bg-surface border-line rounded-card overflow-x-auto border px-2">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Points table{heading && `, ${heading}`}: {table.played} matches played,{' '}
            {table.remaining} left
          </caption>
          <thead className="text-ink-muted font-display text-sm tracking-wider uppercase">
            <tr>
              <th scope="col" className="px-1.5 py-2 text-left font-semibold">
                <span className="sr-only">Place</span>
                <span aria-hidden>#</span>
              </th>
              <th scope="col" className="px-1.5 py-2 text-left font-semibold">
                Team
              </th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={head}>
                  <abbr title={c.long} className="no-underline">
                    {c.short}
                  </abbr>
                </th>
              ))}
              <th scope="col" className={head}>
                <abbr title="Net run rate" className="no-underline">
                  NRR
                </abbr>
              </th>
              <th scope="col" className={head}>
                Pts
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const why = note(row, rows[i + 1]);
              return (
                <Fragment key={row.teamId}>
                  <tr
                    className={`border-line border-t ${i < through ? 'bg-brand/10' : ''} ${
                      i === through - 1 && !why
                        ? 'border-b-brand border-b-2 [border-bottom-style:dashed]'
                        : ''
                    }`}
                  >
                    <td
                      className={`font-display px-1.5 py-3 text-base font-extrabold tabular-nums ${
                        i < through ? 'text-brand' : 'text-ink-muted'
                      }`}
                    >
                      {row.position}
                    </td>
                    <th scope="row" className="px-1.5 py-3 text-left font-semibold">
                      <span className="flex items-center gap-2">
                        <TeamBadge team={t.teams.find((team) => team.id === row.teamId)} />
                        {name(row.teamId)}
                      </span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={cell}>
                        {row[c.key] as number}
                      </td>
                    ))}
                    <td className={`${cell} ${row.nrr < 0 ? 'text-wicket' : ''}`}>
                      {formatNrr(row.nrr)}
                    </td>
                    <td className={`${cell} font-display text-lg font-extrabold`}>{row.points}</td>
                  </tr>
                  {why && (
                    <tr
                      className={
                        i === through - 1
                          ? 'border-b-brand border-b-2 [border-bottom-style:dashed] bg-brand/10'
                          : i < through - 1
                            ? 'bg-brand/10'
                            : undefined
                      }
                    >
                      <td />
                      <td
                        colSpan={columns.length + 3}
                        className="text-ink-muted px-1.5 pb-3 text-xs"
                      >
                        {why}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {through > 0 && (
        <p className="text-ink-muted text-sm">The top {through} go through to the next stage.</p>
      )}
      <p className="text-ink-muted text-sm">
        {table.remaining === 0 && table.played > 0
          ? 'All matches are done.'
          : `${table.played} done, ${table.remaining} left. The table updates as results come in.`}
      </p>
      {table.carriedFrom && (
        <p className="text-ink-muted text-sm">
          Results between these teams in {table.carriedFrom} count here too.
        </p>
      )}
      {table.needsDraw.map((teams) => (
        <DrawOfLots
          key={drawKey(teams)}
          tournament={t}
          teams={teams.map((id) => ({ id, name: name(id) }))}
          canEdit={canEdit}
        />
      ))}
      {canEdit && <RecordedDraws tournament={t} table={table} name={name} />}
      {table.played > 0 && <NrrFigures tournament={t} rows={rows} name={name} />}
    </section>
  );
}

/** The runs and overs behind each net run rate, so anyone can check the sum. */
function NrrFigures({
  tournament: t,
  rows,
  name,
}: {
  tournament: TournamentDetails;
  rows: StandingsRow[];
  name: (id: string) => string;
}) {
  const overs = (balls: number) => formatOvers(balls, t.playing_conditions.ballsPerOver);
  return (
    <details className="text-sm">
      <summary className="text-brand cursor-pointer font-semibold">
        How net run rate is worked out
      </summary>
      <p className="text-ink-muted mt-2">
        Runs scored per over, minus runs conceded per over. A team that is all out counts as facing
        its full overs. Walkovers and matches with no result don’t count.
      </p>
      <ul className="mt-2 flex flex-col gap-1 tabular-nums">
        {rows.map((r) => (
          <li key={r.teamId}>
            <strong>{name(r.teamId)}</strong>:{' '}
            {r.ballsFor + r.ballsAgainst === 0
              ? 'nothing counted yet'
              : `scored ${r.runsFor} in ${overs(r.ballsFor)} overs, conceded ${r.runsAgainst} in ${overs(r.ballsAgainst)} overs = ${formatNrr(r.nrr)}`}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The same teams in any order are the same draw. Teams added together come back from the database
 * in no fixed order, and a key that changed on a refresh would clear the places already picked.
 */
export const drawKey = (teams: readonly string[]) => [...teams].sort().join();

/**
 * Places picked but not saved yet, by tournament and draw. While results refresh, the table can
 * drop a draw for a moment and show it again; kept here, the places picked survive that.
 */
const pickedDraws = new Map<string, string[]>();

/** Teams nothing separates: the organizer draws lots on the ground and records the order. */
export function DrawOfLots({
  tournament: t,
  teams,
  canEdit,
}: {
  tournament: TournamentDetails;
  teams: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const online = useOnline();
  const update = useUpdateTournament(t.id);
  const picked = `${t.id}:${drawKey(teams.map((team) => team.id))}`;
  const [order, setOrderState] = useState<string[]>(
    () => pickedDraws.get(picked) ?? teams.map(() => ''),
  );
  const setOrder = (change: (now: string[]) => string[]) =>
    setOrderState((now) => {
      const next = change(now);
      pickedDraws.set(picked, next);
      return next;
    });
  const [error, setError] = useState<string | null>(null);
  const list = teams
    .map((team) => team.name)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (order.some((id) => !id)) return setError('Choose a team for every place.');
    if (new Set(order).size !== order.length) return setError('Choose each team once.');
    setError(null);
    update.mutate(
      { draws: recordDraw(t.draws, order) },
      {
        onSuccess: () => pickedDraws.delete(picked),
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };

  return (
    <section
      aria-label="Draw of lots"
      className="bg-surface-muted rounded-card flex flex-col gap-3 p-4"
    >
      <p>
        <strong>{list}</strong> are level on everything, so a draw of lots decides their order.
      </p>
      {canEdit ? (
        <form onSubmit={save} className="flex flex-col gap-3" noValidate>
          <p className="text-ink-muted text-sm">
            Draw lots with all the teams present, then record the order here.
          </p>
          {order.map((value, i) => (
            <label key={i} className="flex flex-col gap-1 text-sm font-semibold">
              Drawn {i + 1}
              <select
                value={value}
                onChange={(event) =>
                  setOrder((now) => now.map((id, j) => (j === i ? event.target.value : id)))
                }
                className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
              >
                <option value="">Choose a team</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <FormError message={error} />
          <PrimaryButton type="submit" disabled={!online || update.isPending}>
            Save the draw
          </PrimaryButton>
        </form>
      ) : (
        <p className="text-ink-muted text-sm">The organizer hasn’t recorded the draw yet.</p>
      )}
    </section>
  );
}

/** Draws in use in this table, so a mistake can be taken back. */
function RecordedDraws({
  tournament: t,
  table,
  name,
}: {
  tournament: TournamentDetails;
  table: GroupTable;
  name: (id: string) => string;
}) {
  const online = useOnline();
  const update = useUpdateTournament(t.id);
  const inTable = new Set(table.rows.map((r) => r.teamId));
  const draws = t.draws.filter((draw) => draw.every((id) => inTable.has(id)));
  if (draws.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {draws.map((draw) => (
        <li key={draw.join()} className="flex flex-wrap items-center justify-between gap-2">
          <span>Draw of lots: {draw.map(name).join(', then ')}</span>
          <button
            type="button"
            disabled={!online || update.isPending}
            onClick={() => update.mutate({ draws: withoutDraw(t.draws, draw) })}
            className="text-wicket font-semibold disabled:opacity-60"
          >
            Clear the draw
          </button>
        </li>
      ))}
    </ul>
  );
}
