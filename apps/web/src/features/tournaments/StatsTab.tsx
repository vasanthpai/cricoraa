import {
  leaderboard,
  rateMinimums,
  suggestAwards,
  type PlayerStats,
  type RateMinimums,
} from '@cricoraa/engine';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useOnline } from '../../lib/use-online';
import { FormError, PrimaryButton, TextField } from '../teams/fields';
import { tournamentErrorMessage, type Fixture, type TournamentDetails } from './api';
import {
  awardRows,
  BOARDS,
  boardUnit,
  boardValue,
  customAwardKey,
  figureLines,
  isAwardKey,
  minimumsText,
  recordLines,
  suggestionText,
  winnersText,
  type AwardRow,
} from './leaderboards';
import {
  useAwards,
  useRemoveAward,
  useSaveAward,
  useTournamentStats,
  type TournamentStats,
} from './stats-api';

/** Names for the stats: players from the stats or the squads, teams from the tournament. */
export function useStatsNames(t: TournamentDetails, stats: TournamentStats | undefined) {
  return useMemo(() => {
    const squadName = new Map(t.teams.flatMap((team) => team.squad.map((p) => [p.id, p.name])));
    const squadTeam = new Map(t.teams.flatMap((team) => team.squad.map((p) => [p.id, team.id])));
    const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
    const playerName = (id: string) => stats?.names.get(id) ?? squadName.get(id) ?? 'Player';
    const teamOf = (id: string) => {
      const teamId = stats?.players.find((p) => p.playerId === id)?.teamId ?? squadTeam.get(id);
      return teamId ? teamName(teamId) : null;
    };
    return { teamName, playerName, teamOf };
  }, [t, stats]);
}

/** Awards, leaderboards and records, worked out from every ball of the tournament. */
export function StatsTab({
  tournament: t,
  fixtures,
  canEdit,
}: {
  tournament: TournamentDetails;
  fixtures: Fixture[];
  canEdit: boolean;
}) {
  const stats = useTournamentStats(t, fixtures);
  const names = useStatsNames(t, stats.data);
  const minimums = rateMinimums(t.rules, t.playing_conditions);
  const ballsPerOver = t.playing_conditions.ballsPerOver;

  if (stats.isPending && stats.fetchStatus !== 'idle') {
    return <p className="text-ink-muted">Adding up every ball…</p>;
  }
  if (stats.isError) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the stats. Check your connection.
      </p>
    );
  }
  const players = stats.data?.players ?? [];
  return (
    <div className="flex flex-col gap-6">
      <Link to={`/t/${t.slug}/summary`} className="text-brand self-start font-semibold">
        Tournament summary →
      </Link>
      <Awards
        tournament={t}
        players={players}
        minimums={minimums}
        canEdit={canEdit}
        names={names}
      />
      {players.length === 0 ? (
        <p className="text-ink-muted">Leaderboards appear once the first ball is bowled.</p>
      ) : (
        <>
          <Leaderboards
            players={players}
            minimums={minimums}
            ballsPerOver={ballsPerOver}
            names={names}
          />
          <Records stats={stats.data!} ballsPerOver={ballsPerOver} names={names} />
        </>
      )}
    </div>
  );
}

type Names = ReturnType<typeof useStatsNames>;

/** The boards, each a top 10 (or `limit`); tap a player for their tournament figures. */
export function Leaderboards({
  players,
  minimums,
  ballsPerOver,
  names,
  limit = 10,
}: {
  players: readonly PlayerStats[];
  minimums: RateMinimums;
  ballsPerOver: number;
  names: Names;
  limit?: number;
}) {
  return (
    <section aria-label="Leaderboards" className="flex flex-col gap-5">
      <h2 className="text-lg font-bold">Leaderboards</h2>
      {BOARDS.map(({ kind, title }) => {
        const rows = leaderboard(players, kind, { minimums, limit, ballsPerOver });
        const note = minimumsText(kind, minimums);
        return (
          <section key={kind} aria-label={title} className="flex flex-col gap-2">
            <h3 className="font-semibold">{title}</h3>
            {rows.length === 0 ? (
              <p className="text-ink-muted text-sm">Nobody yet.</p>
            ) : (
              <ol className="bg-surface border-line rounded-card divide-line divide-y border">
                {rows.map((row) => {
                  const player = players.find((p) => p.playerId === row.playerId)!;
                  return (
                    <li key={row.playerId}>
                      <details>
                        <summary className="flex cursor-pointer items-center gap-3 px-4 py-2">
                          <span className="text-ink-muted w-6 tabular-nums">{row.rank}</span>
                          <span className="flex-1">
                            <span className="font-semibold">{names.playerName(row.playerId)}</span>{' '}
                            <span className="text-ink-muted text-sm">
                              {names.teamName(row.teamId)}
                            </span>
                          </span>
                          <span
                            className="font-score tabular-nums"
                            aria-label={`${boardValue(kind, row.value)} ${boardUnit(kind, row.value)}`}
                          >
                            {boardValue(kind, row.value)}
                          </span>
                        </summary>
                        <ul className="text-ink-muted flex flex-col gap-1 px-4 pb-3 text-sm">
                          {figureLines(player, ballsPerOver).map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                          <li>
                            <Link to={`/p/${row.playerId}`} className="text-brand font-semibold">
                              Player page
                            </Link>
                          </li>
                        </ul>
                      </details>
                    </li>
                  );
                })}
              </ol>
            )}
            {note && <p className="text-ink-muted text-xs">{note}</p>}
          </section>
        );
      })}
    </section>
  );
}

export function Records({
  stats,
  ballsPerOver,
  names,
}: {
  stats: TournamentStats;
  ballsPerOver: number;
  names: Names;
}) {
  const lines = recordLines(stats.records, names.playerName, names.teamName, ballsPerOver);
  if (lines.length === 0) return null;
  return (
    <section aria-label="Records" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Records</h2>
      <dl className="bg-surface border-line rounded-card divide-line divide-y border">
        {lines.map(({ label, text }) => (
          <div key={label} className="flex flex-col px-4 py-2">
            <dt className="text-ink-muted text-sm">{label}</dt>
            <dd className="font-semibold">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The awards. The app suggests a winner from the stats, with the numbers; the organizer
 * confirms or picks someone else, and can add awards of their own. Others see what is confirmed.
 */
export function Awards({
  tournament: t,
  players,
  minimums,
  canEdit,
  names,
}: {
  tournament: TournamentDetails;
  players: readonly PlayerStats[];
  minimums: RateMinimums;
  canEdit: boolean;
  names: Names;
}) {
  const saved = useAwards(t.id);
  const suggestions = useMemo(
    () =>
      players.length > 0
        ? suggestAwards(players, minimums, t.playing_conditions.ballsPerOver)
        : null,
    [players, minimums, t.playing_conditions.ballsPerOver],
  );
  const rows = awardRows(suggestions, saved.data ?? []).filter(
    (row) => canEdit || row.saved?.player_id,
  );
  if (!canEdit && rows.length === 0) return null;
  return (
    <section aria-label="Awards" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Awards</h2>
      {canEdit && (
        <p className="text-ink-muted text-sm">
          The app suggests winners from the stats. Confirm them, or pick someone else. Everyone sees
          an award once you confirm it.
        </p>
      )}
      {/* Read-only on the summary: side by side, like a row of trophies. */}
      <ul
        className={
          canEdit ? 'flex flex-col gap-2' : 'grid gap-2 md:grid-cols-2 lg:grid-cols-4 lg:gap-3'
        }
      >
        {rows.map((row) => (
          <AwardCard
            key={row.award}
            tournament={t}
            row={row}
            canEdit={canEdit}
            names={names}
            order={rows.length}
          />
        ))}
      </ul>
      {canEdit && <AddAward tournament={t} taken={rows.map((r) => r.award)} />}
    </section>
  );
}

/** Everyone in the tournament's squads, for picking a winner. */
function squadPlayers(t: TournamentDetails) {
  return t.teams.flatMap((team) =>
    team.squad.map((p) => ({ id: p.id, label: `${p.name} (${team.name})` })),
  );
}

function AwardCard({
  tournament: t,
  row,
  canEdit,
  names,
  order,
}: {
  tournament: TournamentDetails;
  row: AwardRow;
  canEdit: boolean;
  names: Names;
  order: number;
}) {
  const online = useOnline();
  const save = useSaveAward(t.id);
  const remove = useRemoveAward(t.id);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestion = row.suggestion;
  const suggested = suggestion?.playerIds.length === 1 ? suggestion.playerIds[0]! : null;
  const winner = row.saved?.player_id ?? null;
  const who = (ids: readonly string[]) => winnersText(ids, names.playerName, names.teamOf);

  const store = (playerId: string | null, note: string | null) => {
    setError(null);
    save.mutate(
      {
        award: row.award,
        title: row.title,
        player_id: playerId,
        suggested_player_id: suggested,
        note,
        sort_order: row.saved?.sort_order ?? order,
      },
      {
        onSuccess: () => setPicking(false),
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };

  return (
    <li className="bg-surface border-line border-l-brand rounded-card flex flex-col gap-1 border border-l-4 p-4">
      <p className="text-ink-muted text-xs font-bold tracking-wider uppercase">{row.title}</p>
      {winner ? (
        <p className="font-display text-score text-xl font-bold">{who([winner])}</p>
      ) : (
        canEdit && <p className="text-ink-muted">Not given yet</p>
      )}
      {row.saved?.note && <p className="text-sm">{row.saved.note}</p>}
      {canEdit && suggestion && isAwardKey(row.award) && (
        <p className="text-sm">
          Suggested: {who(suggestion.playerIds)} · {suggestionText(row.award, suggestion.value)}
          {suggestion.playerIds.length > 1 && ' (level: pick one)'}
        </p>
      )}
      {canEdit && !suggestion && !row.custom && (
        <p className="text-ink-muted text-sm">No suggestion yet.</p>
      )}
      {canEdit && picking && (
        <PickWinner
          label={`Winner of ${row.title}`}
          players={squadPlayers(t)}
          initial={winner ?? suggested ?? ''}
          note={row.saved?.note ?? ''}
          saving={save.isPending}
          onCancel={() => setPicking(false)}
          onSave={store}
        />
      )}
      {canEdit && !picking && (
        <div className="flex flex-wrap gap-4 pt-1 text-sm font-semibold">
          {suggested && winner !== suggested && (
            <button
              type="button"
              disabled={!online || save.isPending}
              onClick={() => store(suggested, row.saved?.note ?? null)}
              className="text-brand disabled:opacity-60"
            >
              Confirm {names.playerName(suggested)}
            </button>
          )}
          <button type="button" onClick={() => setPicking(true)} className="text-brand">
            {winner ? 'Change' : 'Pick someone'}
          </button>
          {(row.custom || winner) && (
            <button
              type="button"
              disabled={!online || remove.isPending || save.isPending}
              onClick={() =>
                row.custom
                  ? remove.mutate(row.award, {
                      onError: (cause) => setError(tournamentErrorMessage(cause, 'remove it')),
                    })
                  : store(null, null)
              }
              className="text-wicket disabled:opacity-60"
            >
              {row.custom ? 'Remove award' : 'Clear'}
            </button>
          )}
        </div>
      )}
      <FormError message={error} />
    </li>
  );
}

function PickWinner({
  label,
  players,
  initial,
  note: savedNote,
  saving,
  onCancel,
  onSave,
}: {
  label: string;
  players: { id: string; label: string }[];
  initial: string;
  note: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (playerId: string | null, note: string | null) => void;
}) {
  const online = useOnline();
  const [playerId, setPlayerId] = useState(initial);
  const [note, setNote] = useState(savedNote);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(playerId || null, note.trim() || null);
  };
  return (
    <form onSubmit={submit} aria-label={label} className="flex flex-col gap-3 pt-2" noValidate>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Winner
        <select
          value={playerId}
          onChange={(event) => setPlayerId(event.target.value)}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">Nobody yet</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <TextField
        label="Note (optional)"
        value={note}
        maxLength={200}
        onChange={(event) => setNote(event.target.value)}
        autoComplete="off"
      />
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="border-line rounded-button border px-4 py-2 font-semibold"
        >
          Cancel
        </button>
        <PrimaryButton type="submit" disabled={!online || saving}>
          Save
        </PrimaryButton>
      </div>
    </form>
  );
}

/** An award of the organizer's own, such as "Emerging player". */
function AddAward({ tournament: t, taken }: { tournament: TournamentDetails; taken: string[] }) {
  const online = useOnline();
  const save = useSaveAward(t.id);
  const [title, setTitle] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = title.trim();
    if (!name) return setError('Give the award a name.');
    setError(null);
    save.mutate(
      {
        award: customAwardKey(name, taken),
        title: name,
        player_id: playerId || null,
        suggested_player_id: null,
        note: null,
        sort_order: taken.length,
      },
      {
        onSuccess: () => {
          setTitle('');
          setPlayerId('');
        },
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };
  return (
    <form
      onSubmit={submit}
      aria-label="Add an award"
      className="border-line rounded-card flex flex-col gap-3 border border-dashed p-4"
      noValidate
    >
      <TextField
        label="Award of your own"
        placeholder="Emerging player, fair play…"
        value={title}
        maxLength={60}
        onChange={(event) => setTitle(event.target.value)}
        autoComplete="off"
      />
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Winner
        <select
          value={playerId}
          onChange={(event) => setPlayerId(event.target.value)}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">Pick later</option>
          {squadPlayers(t).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || save.isPending}>
        + Add award
      </PrimaryButton>
    </form>
  );
}

/** The top three run scorers, beside the table on a computer. Nothing until runs are scored. */
export function TopRunScorers({
  tournament: t,
  fixtures,
}: {
  tournament: TournamentDetails;
  fixtures: Fixture[];
}) {
  const stats = useTournamentStats(t, fixtures);
  const names = useStatsNames(t, stats.data);
  const minimums = rateMinimums(t.rules, t.playing_conditions);
  const rows = leaderboard(stats.data?.players ?? [], 'runs', {
    minimums,
    limit: 3,
    ballsPerOver: t.playing_conditions.ballsPerOver,
  }).filter((row) => row.value > 0);
  if (rows.length === 0) return null;
  return (
    <section aria-label="Top run scorers" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Top run scorers</h2>
      <ol className="bg-surface border-line rounded-card divide-line divide-y border">
        {rows.map((row) => (
          <li key={row.playerId}>
            <Link to={`/p/${row.playerId}`} className="flex items-center gap-3 px-4 py-2.5">
              <span className="font-display text-ink-muted w-5 text-lg font-extrabold">
                {row.rank}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{names.playerName(row.playerId)}</span>
                <span className="text-ink-muted text-sm">{names.teamName(row.teamId)}</span>
              </span>
              <span className="font-display text-2xl font-extrabold tabular-nums">
                {boardValue('runs', row.value)}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
