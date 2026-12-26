import { Link } from 'react-router';
import { useMatchList, type MatchListFilters } from '../matches/list-api';
import { MatchRows } from '../matches/MatchRows';
import { SECTION_TITLE, WRAP } from './parts';

const SHOWN = 4;
const LIVE: MatchListFilters = {
  scope: 'public',
  status: 'live',
  overs: null,
  search: '',
  oldestFirst: false,
};
const FINISHED: MatchListFilters = { ...LIVE, status: 'finished' };

/**
 * Real public matches on the home page: live now and the latest results. Hidden while there are
 * none, so a quiet day shows no empty box.
 */
export function LiveAndRecent() {
  const live = useMatchList(LIVE, SHOWN);
  const finished = useMatchList(FINISHED, SHOWN);
  const liveRows = live.data?.pages[0] ?? [];
  const finishedRows = finished.data?.pages[0] ?? [];
  if (liveRows.length === 0 && finishedRows.length === 0) return null;

  return (
    <section
      aria-labelledby="matches-title"
      className={`${WRAP} flex flex-col gap-4 py-10 lg:py-14`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="matches-title" className={SECTION_TITLE}>
          {liveRows.length > 0 ? 'Live right now' : 'Latest results'}
        </h2>
        <Link to="/matches" className="text-brand font-display font-bold tracking-wide uppercase">
          See all matches
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {liveRows.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-ink-muted font-display text-sm font-bold tracking-wider uppercase">
              Live
            </h3>
            <MatchRows rows={liveRows} />
          </div>
        )}
        {finishedRows.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-ink-muted font-display text-sm font-bold tracking-wider uppercase">
              Finished
            </h3>
            <MatchRows rows={finishedRows} />
          </div>
        )}
      </div>
    </section>
  );
}
