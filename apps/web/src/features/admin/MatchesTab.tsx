import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { FormError, PrimaryButton, TextAreaField } from '../teams/fields';
import {
  useAdminMatch,
  useAdminMatchList,
  useFinishFix,
  useFreeLock,
  useScoreCheck,
  useStartFix,
} from './api';
import { ACTIONS, agoText, checkText, matchIdIn, refusalText, type AdminMatch } from './health';
import { LevelBadge } from './LevelBadge';
import { FilterSelect, ListSearch, ListTable, TD, TH, useListParams } from './ListParts';
import {
  dateText,
  label,
  MATCH_PROBLEMS,
  MATCH_STATUSES,
  matchFiltersFrom,
  matchNotes,
  type MatchListFilters,
} from './lists';
import { count } from './overview';

const BUTTON = 'rounded-button border px-4 py-2 font-semibold disabled:opacity-50';
const PLAIN = `${BUTTON} bg-surface border-line`;
const MAIN = `${BUTTON} bg-brand text-brand-ink border-brand`;
const CARD = 'bg-surface border-line rounded-card flex flex-col items-start gap-3 border px-4 py-3';

/**
 * Every match, newest first, with what needs a look; a row opens the repairs below. A pasted
 * link or ID opens its match straight away, as before.
 */
export function MatchesTab() {
  const { params, update } = useListParams();
  const matchId = matchIdIn(params.get('match') ?? '');
  if (matchId) {
    return (
      <>
        <Link
          to={{ search: `?${without(params, 'match')}` }}
          className="text-brand self-start font-semibold"
        >
          ← All matches
        </Link>
        <MatchSupport key={matchId} matchId={matchId} />
      </>
    );
  }
  const filters = matchFiltersFrom(params);
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
        <ListSearch
          key={filters.search}
          id="admin-match"
          label="Team, tournament, or match link or ID"
          placeholder="Paste the link the scorer sent"
          initial={filters.search}
          onFind={(text) => {
            const id = matchIdIn(text);
            if (id) update({ match: id, q: null });
            else update({ q: text });
          }}
        />
        <FilterSelect
          label="Status"
          any="Any"
          choices={MATCH_STATUSES}
          value={filters.status}
          onChange={(status) => update({ status })}
        />
        <FilterSelect
          label="Needs a look"
          any="Anything"
          choices={MATCH_PROBLEMS}
          value={filters.problem}
          onChange={(problem) => update({ problem })}
        />
      </div>
      <MatchList filters={filters} />
    </>
  );
}

const without = (params: URLSearchParams, key: string) => {
  const next = new URLSearchParams(params);
  next.delete(key);
  return next;
};

function MatchList({ filters }: { filters: MatchListFilters }) {
  const list = useAdminMatchList(filters);
  const { params } = useListParams();
  const filtered = filters.status !== null || filters.problem !== null || filters.search !== '';
  return (
    <ListTable
      label="Every match"
      list={list.data}
      page={filters.page}
      words={['match', 'matches']}
      loading={list.isFetching}
      failed={list.isError}
      empty={filtered ? 'No matches fit these filters.' : 'No matches yet.'}
    >
      <thead>
        <tr>
          <th className={TH}>When</th>
          <th className={TH}>Match</th>
          <th className={TH}>Status</th>
          <th className={`${TH} text-right`}>Entries</th>
          <th className={TH}>Last entry</th>
          <th className={TH}>Needs a look</th>
        </tr>
      </thead>
      <tbody>
        {list.data?.rows.map((row) => {
          const open = new URLSearchParams(params);
          open.set('match', row.matchId);
          return (
            <tr key={row.matchId}>
              <td className={`${TD} whitespace-nowrap`}>{dateText(row.playedAt)}</td>
              <th scope="row" className={`${TD} text-left font-normal`}>
                <Link to={{ search: `?${open}` }} className="text-brand font-semibold">
                  {row.teams ? row.teams.join(' v ') : 'Private match'}
                </Link>
                <span className="text-ink-muted block text-xs">
                  {row.tournament ?? (row.teams ? 'Quick match' : row.matchId.slice(0, 8))}
                </span>
              </th>
              <td className={TD}>{label(MATCH_STATUSES, row.status)}</td>
              <td className={`${TD} text-right tabular-nums`}>{count(row.events)}</td>
              <td className={`${TD} whitespace-nowrap`}>
                {row.lastBallAt ? agoText(row.lastBallAt, list.dataUpdatedAt) : '–'}
              </td>
              <td className={TD}>
                <ul className="flex flex-wrap gap-1">
                  {matchNotes(row).map((note) => (
                    <li
                      key={note}
                      className="border-extra text-extra rounded-button border px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
                    >
                      {note}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          );
        })}
      </tbody>
    </ListTable>
  );
}

function MatchSupport({ matchId }: { matchId: string }) {
  const match = useAdminMatch(matchId);
  if (match.isPending) return <p className="text-ink-muted">Looking…</p>;
  if (match.data === undefined) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the match. Check your connection.
      </p>
    );
  }
  if (match.data === null) return <p>No match has this ID. It may have been deleted.</p>;
  const now = match.dataUpdatedAt;
  return (
    <section
      aria-label="Match"
      className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start"
    >
      <div className="flex flex-col gap-4">
        <Support match={match.data} now={now} />
        <Details match={match.data} now={now} />
      </div>
      <div className="flex flex-col gap-4 lg:row-span-2">
        <Score matchId={matchId} />
        {match.data.lock && (
          <ScoringPhone
            matchId={matchId}
            // Every ball renews the lock for 10 minutes.
            active={match.data.lock.until !== null && Date.parse(match.data.lock.until) > now}
          />
        )}
      </div>
      <History match={match.data} now={now} />
    </section>
  );
}

function Details({ match, now }: { match: AdminMatch; now: number }) {
  const hidden =
    match.actions.find((a) => a.action === 'hidePage' || a.action === 'showPage')?.action ===
    'hidePage';
  const rows: [string, ReactNode][] = [
    ['Status', match.status],
    [
      'Visible to',
      match.visibility === 'public' && !hidden ? 'everyone' : 'the organizer and scorer only',
    ],
    ['Created', agoText(match.createdAt, now)],
    ['Entries stored', count(match.events)],
    ['Last entry', match.lastBallAt ? agoText(match.lastBallAt, now) : 'none yet'],
  ];
  return (
    <div className={CARD}>
      <div>
        <h2 className="text-lg font-semibold">
          {match.teams ? match.teams.join(' v ') : 'Private match'}
        </h2>
        <p className="text-ink-muted text-xs break-all">{match.matchId}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {match.visibility === 'public' ? (
        <div className="flex flex-wrap gap-x-5">
          {!hidden && (
            <Link to={`/m/${match.matchId}`} className="text-brand font-semibold">
              Open the live page
            </Link>
          )}
          <Link to={`/admin/pages?page=/m/${match.matchId}`} className="text-brand font-semibold">
            {hidden ? 'Show it again' : 'Hide this page'}
          </Link>
        </div>
      ) : (
        !match.help && (
          <p className="text-ink-muted text-sm">Admins don’t see its teams or score.</p>
        )
      )}
    </div>
  );
}

/** Fixing the match itself: only when its people asked, and only with a reason. */
function Support({ match, now }: { match: AdminMatch; now: number }) {
  const start = useStartFix(match.matchId);
  const finish = useFinishFix(match.matchId);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!match.help) {
    return (
      <div className={CARD}>
        <h2 className="font-semibold">Fix this match</h2>
        <p className="text-ink-muted text-sm">
          Nobody asked for help, so it can’t be changed. The organizer or scorer taps{' '}
          <strong>Get help</strong> on the match’s page.
        </p>
      </div>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 3) return setError('Give a reason.');
    setError(null);
    start.mutate(reason, { onError: () => setError('Couldn’t start. Try again.') });
  };
  return (
    <section aria-label="Fix this match" className={CARD}>
      <h2 className="font-semibold">They asked for help {agoText(match.help.askedAt, now)}</h2>
      <p>“{match.help.note}”</p>
      {match.inTournament && match.status === 'completed' && (
        <p className="text-extra text-sm">
          This result counts in a tournament. A different result changes the table and who goes
          through. If the next round has started, its teams stay until the organizer changes them.
        </p>
      )}
      {match.fixing === null ? (
        <form onSubmit={submit} className="flex w-full flex-col gap-3" noValidate>
          <TextAreaField
            label="Reason for the fix"
            rows={2}
            maxLength={200}
            value={reason}
            placeholder="Over 4, ball 2 was a six, as both captains agreed"
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-ink-muted text-sm">
            Everyone who can see the match sees this once you change something.
          </p>
          <FormError message={error} />
          <PrimaryButton type="submit" disabled={start.isPending}>
            Start fixing
          </PrimaryButton>
        </form>
      ) : (
        <>
          <p className="text-sm">
            <span className="text-ink-muted">Your reason:</span> {match.fixing}
          </p>
          <p className="text-ink-muted text-sm">
            Change a ball from the scorecard in scoring, or the toss and XIs on the match’s page.
            Finish when you’re done, so the scorer can carry on.
          </p>
          {finish.isError && <FormError message={finish.error.message} />}
          <div className="flex flex-wrap gap-2">
            <Link to={`/matches/${match.matchId}`} className={MAIN}>
              Open the match
            </Link>
            <button
              type="button"
              className={PLAIN}
              disabled={finish.isPending}
              onClick={() => finish.mutate()}
            >
              {finish.isPending ? 'Finishing…' : 'Finish and give it back'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Score({ matchId }: { matchId: string }) {
  const check = useScoreCheck(matchId);
  const found = check.data && checkText(check.data.check);
  return (
    <div className={CARD}>
      <h2 className="font-semibold">Score</h2>
      <p className="text-ink-muted text-sm">
        Adds up every stored ball again and compares. Rebuilding changes the score shown, never a
        ball.
      </p>
      {found && (
        <p role="status" className="flex items-start gap-2">
          <LevelBadge level={found.level} />
          <span>
            {check.data.rebuilt ? 'Rebuilt. ' : ''}
            {found.text}
          </span>
        </p>
      )}
      {check.isError && (
        <p role="alert" className="text-wicket">
          {check.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {found?.rebuild && (
          <button
            type="button"
            className={MAIN}
            disabled={check.isPending}
            onClick={() => check.mutate('rebuild')}
          >
            Rebuild the score
          </button>
        )}
        <button
          type="button"
          className={PLAIN}
          disabled={check.isPending}
          onClick={() => check.mutate('check')}
        >
          {check.isPending ? 'Working…' : found ? 'Check again' : 'Check the score'}
        </button>
      </div>
    </div>
  );
}

function ScoringPhone({ matchId, active }: { matchId: string; active: boolean }) {
  const free = useFreeLock(matchId);
  const [sure, setSure] = useState(false);
  return (
    <div className={CARD}>
      <h2 className="font-semibold">Scoring phone</h2>
      <p>
        {active
          ? 'A phone is scoring this match now.'
          : 'A phone holds this match, but hasn’t sent anything for 10 minutes.'}
      </p>
      {sure && (
        <p className="text-extra text-sm">
          The next phone that opens scoring takes over. Balls the old phone hasn’t sent yet won’t be
          added. Ask the scorer first.
        </p>
      )}
      {free.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t free it. Try again.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={PLAIN}
          disabled={free.isPending}
          onClick={() => (sure ? free.mutate() : setSure(true))}
        >
          {sure ? 'Yes, free it' : 'Free the scoring phone'}
        </button>
        {sure && (
          <button type="button" className={PLAIN} onClick={() => setSure(false)}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function History({ match, now }: { match: AdminMatch; now: number }) {
  return (
    <div className={CARD}>
      <h2 className="font-semibold">Refused in the last 30 days</h2>
      {match.refused.length === 0 ? (
        <p className="text-ink-muted">Nothing.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {match.refused.map((r) => (
            <li key={`${r.reason}-${r.seq}`}>{refusalText(r, now)}</li>
          ))}
        </ul>
      )}
      <h2 className="font-semibold">What admins did</h2>
      {match.actions.length === 0 ? (
        <p className="text-ink-muted">Nothing.</p>
      ) : (
        <ul aria-label="What admins did" className="flex flex-col gap-1 text-sm">
          {match.actions.map((a) => (
            <li key={`${a.action}-${a.at}`}>
              {ACTIONS[a.action]} by {a.mine ? 'you' : 'another admin'}, {agoText(a.at, now)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
