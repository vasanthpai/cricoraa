import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CARD_GRID, PAGE } from '../../components/page';
import { useAuth } from '../auth/auth-context';
import {
  useTournamentList,
  type TournamentListFilters,
  type TournamentListStatus,
} from './list-api';
import { TournamentCard } from './TournamentCard';

const STATUS_CHOICES: [TournamentListStatus | null, string][] = [
  [null, 'All'],
  ['upcoming', 'Setting up'],
  ['live', 'Under way'],
  ['finished', 'Finished'],
];

const isStatus = (value: string | null): value is TournamentListStatus =>
  value === 'upcoming' || value === 'live' || value === 'finished';

/**
 * The filters live in the address, so a filtered list can be shared and Back returns to it.
 * Signed in, the list starts with the user's own tournaments and their teams'.
 */
export function tournamentFiltersFrom(
  params: URLSearchParams,
  signedIn: boolean,
): TournamentListFilters {
  const status = params.get('status');
  return {
    scope: signedIn && params.get('scope') !== 'public' ? 'mine' : 'public',
    status: isStatus(status) ? status : null,
    search: params.get('q') ?? '',
    byStart: params.get('sort') === 'start',
  };
}

export function Tournaments() {
  const auth = useAuth();
  const signedIn = auth.status === 'signedIn';
  const [params, setParams] = useSearchParams();
  const filters = tournamentFiltersFrom(params, signedIn);
  const [typed, setTyped] = useState(filters.search);

  const set = (key: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  // Searches once typing pauses, not on every letter.
  useEffect(() => {
    if (typed === filters.search) return;
    const timer = setTimeout(() => set('q', typed.trim() || null), 300);
    return () => clearTimeout(timer);
  });

  const list = useTournamentList(filters);
  const rows = list.data?.pages.flat() ?? [];
  const mine = filters.scope === 'mine';
  const filtered = filters.status !== null || filters.search !== '';

  return (
    <main className={PAGE}>
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-bold">Tournaments</h1>
        {signedIn && (
          <Link
            to="/tournaments/new"
            className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
          >
            New tournament
          </Link>
        )}
      </div>

      {signedIn && (
        <div role="tablist" aria-label="Whose tournaments" className="flex gap-2">
          {(
            [
              ['mine', 'Yours'],
              ['public', 'All public'],
            ] as const
          ).map(([scope, label]) => (
            <button
              key={scope}
              type="button"
              role="tab"
              aria-selected={filters.scope === scope}
              onClick={() => set('scope', scope === 'mine' ? null : 'public')}
              className={`rounded-button min-h-11 px-4 font-semibold ${
                filters.scope === scope
                  ? 'bg-brand text-brand-ink'
                  : 'bg-surface border-line border'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          Tournament, ground or organizer
          <input
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Search by name"
            className="bg-surface border-line rounded-button border px-3 py-2.5 text-base font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Order
          <select
            value={filters.byStart ? 'start' : 'newest'}
            onChange={(event) => set('sort', event.target.value === 'start' ? 'start' : null)}
            className="bg-surface border-line rounded-button border px-3 py-2.5 text-base font-normal"
          >
            <option value="newest">Newest first</option>
            <option value="start">By start date</option>
          </select>
        </label>
      </div>

      <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
        {STATUS_CHOICES.map(([status, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={filters.status === status}
            onClick={() => set('status', status)}
            className={`rounded-button min-h-11 px-3 text-sm font-semibold ${
              filters.status === status
                ? 'bg-panel text-panel-ink'
                : 'bg-surface border-line border'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <section
        aria-label={mine ? 'Your tournaments' : 'Public tournaments'}
        className="flex flex-col gap-3"
      >
        {list.isPending && <p className="text-ink-muted">Loading tournaments…</p>}
        {list.isError && rows.length === 0 && (
          <p role="alert" className="text-wicket">
            Couldn’t load the tournaments. Check your connection.
          </p>
        )}
        {list.isSuccess && rows.length === 0 && (
          <p className="text-ink-muted">
            {filtered
              ? 'No tournaments fit these filters.'
              : mine
                ? 'No tournaments yet. Create one to set up teams, squads and fixtures.'
                : 'No public tournaments yet.'}
          </p>
        )}
        {rows.length > 0 && (
          <ul className={`${CARD_GRID} lg:grid-cols-3`}>
            {rows.map((t) => (
              <li key={t.id}>
                <TournamentCard
                  tournament={t}
                  href={mine ? `/tournaments/${t.id}` : `/t/${t.slug}`}
                />
              </li>
            ))}
          </ul>
        )}
        {list.hasNextPage && (
          <button
            type="button"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
            className="bg-surface border-line rounded-button min-h-12 self-center border px-6 font-semibold"
          >
            {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </section>
    </main>
  );
}
