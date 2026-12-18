import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAdminMatch, useFreeLock, useScoreCheck } from './api';
import { ACTIONS, agoText, checkText, matchIdIn, refusalText, type AdminMatch } from './health';
import { LevelBadge } from './LevelBadge';
import { count } from './overview';

const BUTTON = 'rounded-button border px-4 py-2 font-semibold disabled:opacity-50';
const PLAIN = `${BUTTON} bg-surface border-line`;
const MAIN = `${BUTTON} bg-brand text-brand-ink border-brand`;
const CARD = 'bg-surface border-line rounded-card flex flex-col items-start gap-3 border px-4 py-3';

/** A scorer called: what is wrong with their match? */
export function MatchesTab() {
  const [params, setParams] = useSearchParams();
  const matchId = matchIdIn(params.get('match') ?? '');
  const [text, setText] = useState(matchId ?? '');
  const [unclear, setUnclear] = useState(false);
  return (
    <>
      <form
        className="flex flex-col gap-2 lg:max-w-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          const id = matchIdIn(text);
          setUnclear(id === null);
          if (id) setParams({ match: id });
        }}
      >
        <label htmlFor="admin-match" className="font-semibold">
          Match link or ID
        </label>
        <div className="flex gap-2">
          <input
            id="admin-match"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste the link the scorer sent"
            className="bg-surface border-line rounded-button min-w-0 flex-1 border px-3 py-2"
          />
          <button type="submit" className={MAIN}>
            Find
          </button>
        </div>
        {unclear && (
          <p role="alert" className="text-wicket text-sm">
            There’s no match ID in that. Paste the whole link of the match page or the live page.
          </p>
        )}
      </form>
      {matchId && <MatchSupport key={matchId} matchId={matchId} />}
    </>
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
      <Details match={match.data} now={now} />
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
  const rows: [string, ReactNode][] = [
    ['Status', match.status],
    ['Visible to', match.visibility === 'public' ? 'everyone' : 'the organizer and scorer only'],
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
        <Link to={`/m/${match.matchId}`} className="text-brand font-semibold">
          Open the live page
        </Link>
      ) : (
        <p className="text-ink-muted text-sm">Admins don’t see its teams or score.</p>
      )}
    </div>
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
