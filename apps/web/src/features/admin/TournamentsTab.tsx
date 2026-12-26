import { Link } from 'react-router';
import { useAdminTournamentList } from './api';
import { FilterSelect, ListSearch, ListTable, TD, TH, useListParams } from './ListParts';
import {
  dateText,
  label,
  TOURNAMENT_STATUSES,
  tournamentFiltersFrom,
  type AdminTournamentRow,
} from './lists';
import { count } from './overview';

/** Every tournament, newest first. A private one shows only its ID, status and counts. */
export function TournamentsTab() {
  const { params, update } = useListParams();
  const filters = tournamentFiltersFrom(params);
  const list = useAdminTournamentList(filters);
  const filtered = filters.status !== null || filters.search !== '';
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
        <ListSearch
          key={filters.search}
          id="admin-tournament"
          label="Name, link, ground, organizer or ID"
          placeholder="Sunday League"
          initial={filters.search}
          onFind={(text) => update({ q: /\/t\/([a-z0-9-]+)/i.exec(text)?.[1] ?? text })}
        />
        <FilterSelect
          label="Status"
          any="Any"
          choices={TOURNAMENT_STATUSES}
          value={filters.status}
          onChange={(status) => update({ status })}
        />
      </div>
      <ListTable
        label="Every tournament"
        list={list.data}
        page={filters.page}
        words={['tournament', 'tournaments']}
        loading={list.isFetching}
        failed={list.isError}
        empty={filtered ? 'No tournaments fit these filters.' : 'No tournaments yet.'}
      >
        <thead>
          <tr>
            <th className={TH}>Made</th>
            <th className={TH}>Tournament</th>
            <th className={TH}>Status</th>
            <th className={`${TH} text-right`}>Teams</th>
            <th className={`${TH} text-right`}>Matches played</th>
            <th className={TH}>Admin</th>
          </tr>
        </thead>
        <tbody>
          {list.data?.rows.map((row) => (
            <tr key={row.tournamentId}>
              <td className={`${TD} whitespace-nowrap`}>{dateText(row.createdAt)}</td>
              <th scope="row" className={`${TD} text-left font-normal`}>
                {row.slug ? (
                  <Link to={`/t/${row.slug}`} className="text-brand font-semibold">
                    {row.name}
                  </Link>
                ) : (
                  <span className="font-semibold">Private tournament</span>
                )}
                <span className="text-ink-muted block text-xs">{detailText(row)}</span>
              </th>
              <td className={TD}>
                {label(TOURNAMENT_STATUSES, row.status)}
                {row.hidden && (
                  <span className="border-extra text-extra rounded-button ml-2 border px-2 py-0.5 text-xs font-semibold">
                    Hidden
                  </span>
                )}
              </td>
              <td className={`${TD} text-right tabular-nums`}>{count(row.teams)}</td>
              <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>
                {count(row.finished)} of {count(row.matches)}
              </td>
              <td className={TD}>
                {row.slug && row.name && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 whitespace-nowrap">
                    <Link
                      to={`/admin/matches?q=${encodeURIComponent(row.name)}`}
                      className="text-brand font-semibold"
                    >
                      Its matches
                    </Link>
                    <Link
                      to={`/admin/pages?page=/t/${row.slug}`}
                      className="text-brand font-semibold"
                    >
                      {row.hidden ? 'Show it again' : 'Hide'}
                    </Link>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </ListTable>
    </>
  );
}

/** The line under the name: the organizer and dates, or the ID of a private one. */
function detailText(row: AdminTournamentRow): string {
  if (!row.slug) return row.tournamentId.slice(0, 8);
  const dates = row.startsOn
    ? row.endsOn && row.endsOn !== row.startsOn
      ? `${dateText(row.startsOn)} – ${dateText(row.endsOn)}`
      : dateText(row.startsOn)
    : null;
  return [row.organizer, dates].filter(Boolean).join(' · ') || 'No organizer or dates yet';
}
