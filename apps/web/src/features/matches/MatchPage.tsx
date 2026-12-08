import { Link, useParams } from 'react-router';
import { battingFirst, describeConditions, type Side } from './setup';
import { useMatch } from './api';

/** A created match. Scoring (3.4) starts from here: openers and bowler, then ball by ball. */
export function MatchPage() {
  const { matchId = '' } = useParams();
  const match = useMatch(matchId);

  if (match.isPending) return <p className="text-ink-muted p-6">Loading match…</p>;
  if (!match.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <p role="alert" className="text-wicket">
          {match.isError ? 'Couldn’t load this match. Check your connection.' : 'Match not found.'}
        </p>
        <Link to="/" className="text-brand font-semibold">
          Back home
        </Link>
      </main>
    );
  }

  const { home, away, toss, playing_conditions: conditions } = match.data;
  const team: Record<Side, { id: string; name: string }> = { home, away };
  const xi = (side: Side) =>
    match
      .data!.match_players.filter((entry) => entry.team_id === team[side].id)
      // No batting order yet (the scorer picks batters as they come in), so sort by name.
      .sort((a, b) => a.players.name.localeCompare(b.players.name));

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">
          {home.name} v {away.name}
        </h1>
        <p className="text-ink-muted text-sm">
          {conditions.name} · {describeConditions(conditions)}
          {match.data.ground && ` · ${match.data.ground}`}
        </p>
      </header>
      {toss && (
        <p className="bg-surface border-line rounded-card border p-4">
          {team[toss.winner].name} won the toss and chose to {toss.choice}.{' '}
          <strong className="text-score">{team[battingFirst(toss)].name} bat first.</strong>
        </p>
      )}
      <p className="text-ink-muted text-sm">
        {match.data.visibility === 'public'
          ? 'Anyone with the link can watch.'
          : 'Only you can see this match.'}{' '}
        Ball-by-ball scoring opens here in the next update.
      </p>
      {(['home', 'away'] as const).map((side) => (
        <section key={side} aria-label={`${team[side].name} XI`} className="flex flex-col gap-2">
          <h2 className="font-semibold">{team[side].name} XI</h2>
          <ol className="bg-surface border-line rounded-card flex flex-col gap-1 border p-4">
            {xi(side).map((entry) => (
              <li key={entry.players.id}>
                {entry.players.name}
                {entry.is_captain && <span className="text-ink-muted"> (c)</span>}
                {entry.is_keeper && <span className="text-ink-muted"> (wk)</span>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </main>
  );
}
