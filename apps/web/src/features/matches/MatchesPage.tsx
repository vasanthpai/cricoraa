import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PAGE } from '../../components/page';
import { useAuth } from '../auth/auth-context';
import {
  useMatchList,
  type MatchListFilters,
  type MatchListScope,
  type MatchListStatus,
} from './list-api';
import { MatchRows } from './MatchRows';

/** The ready-made formats' overs (presets.ts); a test keeps the two in step. */
export const OVERS_CHOICES = [5, 6, 8, 10, 20, 50];

const STATUS_CHOICES: [MatchListStatus | null, string][] = [
  [null, 'All'],
  ['live', 'Live'],
  ['finished', 'Finished'],
  ['scheduled', 'Not started'],
];

const isStatus = (value: string | null): value is MatchListStatus =>
  value === 'live' || value === 'finished' || value === 'scheduled';

/**
 * The filters live in the address, so a filtered list can be shared and Back returns to it.
 * Signed in, the list starts with the user's own matches.
 */
export function filtersFrom(params: URLSearchParams, signedIn: boolean): MatchListFilters {
  const scope = params.get('scope');
  const status = params.get('status');
  const overs = Number(params.get('overs'));
  return {
    scope: signedIn && scope !== 'public' ? 'mine' : 'public',
    status: isStatus(status) ? status : null,
    overs: OVERS_CHOICES.includes(overs) ? overs : null,
    search: params.get('q') ?? '',
    oldestFirst: params.get('sort') === 'oldest',
  };
}

export function MatchesPage() {
  const auth = useAuth();
  const signedIn = auth.status === 'signedIn';
  const [params, setParams] = useSearchParams();
  const filters = filtersFrom(params, signedIn);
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

  const list = useMatchList(filters);
  const rows = list.data?.pages.flat() ?? [];
  const mine = filters.scope === 'mine';
  const filtered = filters.status !== null || filters.overs !== null || filters.search !== '';

  return (
    <main className={PAGE}>
      <h1 className="text-2xl font-bold">Matches</h1>

      {signedIn && (
        <div role="tablist" aria-label="Whose matches" className="flex gap-2">
          {(
            [
              ['mine', 'Yours'],
              ['public', 'All public'],
            ] as [MatchListScope, string][]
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

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          Team or player
          <input
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Search by name"
            className="bg-surface border-line rounded-button border px-3 py-2.5 text-base font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Overs
          <select
            value={filters.overs ?? ''}
            onChange={(event) => set('overs', event.target.value || null)}
            className="bg-surface border-line rounded-button border px-3 py-2.5 text-base font-normal"
          >
            <option value="">Any</option>
            {OVERS_CHOICES.map((overs) => (
              <option key={overs} value={overs}>
                {overs} overs
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Order
          <select
            value={filters.oldestFirst ? 'oldest' : 'newest'}
            onChange={(event) => set('sort', event.target.value === 'oldest' ? 'oldest' : null)}
            className="bg-surface border-line rounded-button border px-3 py-2.5 text-base font-normal"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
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

      <section aria-label="Match list" className="flex flex-col gap-3">
        {list.isPending && <p className="text-ink-muted">Loading matches…</p>}
        {list.isError && rows.length === 0 && (
          <p role="alert" className="text-wicket">
            Couldn’t load the matches. Check your connection.
          </p>
        )}
        {list.isSuccess && rows.length === 0 && (
          <p className="text-ink-muted">
            {filtered
              ? 'No matches fit these filters.'
              : mine
                ? 'No matches yet. Start one, or join a team to see its matches here.'
                : 'No public matches yet.'}
          </p>
        )}
        {rows.length > 0 && (
          <MatchRows rows={rows} hrefOf={(row) => (mine ? `/matches/${row.id}` : `/m/${row.id}`)} />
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
