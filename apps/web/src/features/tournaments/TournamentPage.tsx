import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { rosterOf, teamScores } from '../live/preview';
import { ShareLink, tournamentUrl } from '../live/ShareLiveLink';
import { describeConditions } from '../matches/setup';
import { resultText } from '../scoring/session';
import { useMyTeams, useTeam } from '../teams/api';
import { FormError, OfflineNotice, PrimaryButton, TextField } from '../teams/fields';
import {
  fetchTeamSquads,
  tournamentErrorMessage,
  useAddFixtures,
  useAddTeams,
  useFixtures,
  useFixtureUpdates,
  useRemoveFixture,
  useRemoveTeam,
  useSetSquadPlayer,
  useTournament,
  useUpdateFixture,
  useUpdateTournament,
  type Fixture,
  type TournamentDetails,
} from './api';
import { datesText, RULES_PRESET_LABEL, STATUS_LABEL, whenText } from './labels';
import { PointsTables } from './PointsTable';
import { RecordResult, UndoResult } from './RecordResult';
import { champion, groupTables, offFieldResult } from './table';
import { byRound, isoFromLocal, leagueFixtures, localFromIso, squadPlan } from './tournament-form';

type Tab = 'fixtures' | 'table' | 'teams';

/** The organizer's page for a tournament. Anyone else signed in sees it read-only. */
export function TournamentPage() {
  const { tournamentId = '' } = useParams();
  const auth = useAuth();
  const tournament = useTournament(tournamentId);
  const location = useLocation();
  const skipped = (location.state as { skipped?: number } | null)?.skipped ?? 0;

  if (tournament.isPending) {
    return <main className="text-ink-muted mx-auto max-w-md p-6">Loading tournament…</main>;
  }
  if (!tournament.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-bold">Tournament not found</h1>
        <Link to="/tournaments" className="text-brand font-semibold">
          Back to tournaments
        </Link>
      </main>
    );
  }
  const t = tournament.data;
  const isOwner = auth.status === 'signedIn' && auth.user.id === t.owner_id;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 p-6">
      <TournamentView tournament={t} isOwner={isOwner}>
        {isOwner && <OfflineNotice />}
        {skipped > 0 && (
          <p role="status" className="bg-surface-muted rounded-card px-4 py-3 text-sm">
            {skipped === 1 ? '1 player is' : `${skipped} players are`} in more than one team’s
            squad, so they were added to the first team only. Check squads under Teams.
          </p>
        )}
      </TournamentView>
    </main>
  );
}

/** The tournament's header and tabs, shared by the organizer's page and the public one. */
export function TournamentView({
  tournament: t,
  isOwner,
  children,
}: {
  tournament: TournamentDetails;
  isOwner: boolean;
  children?: ReactNode;
}) {
  const fixtures = useFixtures(t.id);
  const list = useMemo(() => fixtures.data ?? [], [fixtures.data]);
  useFixtureUpdates(t.id, list);
  const tables = useMemo(() => groupTables(t, list), [t, list]);
  const [tab, setTab] = useState<Tab>('fixtures');
  // A finished tournament is read-only until it is reopened.
  const canEdit = isOwner && t.status !== 'completed';
  const dates = datesText(t.starts_on, t.ends_on);
  const winnerId = champion(t, tables);
  const winner = t.teams.find((team) => team.id === winnerId);
  const tabs: Record<Tab, string> = {
    fixtures: 'Fixtures',
    table: 'Table',
    teams: `Teams (${t.teams.length})`,
  };

  return (
    <>
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-muted text-sm">{STATUS_LABEL[t.status]}</p>
          {t.visibility === 'public' && (
            <ShareLink
              url={tournamentUrl(t.slug)}
              what="tournamentLink"
              text={`${t.name}: fixtures, live scores and points table`}
              label="Share"
            />
          )}
        </div>
        <h1 className="text-2xl font-bold">{t.name}</h1>
        <p className="text-ink-muted text-sm">
          {[dates, t.ground, describeConditions(t.playing_conditions)].filter(Boolean).join(' · ')}
        </p>
        <p className="text-ink-muted text-sm">{rulesText(t)}</p>
      </header>
      {children}
      {winner && (
        <p className="bg-surface border-line rounded-card border p-4 text-center">
          Champions: <strong className="text-score text-lg">{winner.name}</strong>
        </p>
      )}

      <div role="tablist" aria-label="Tournament" className="border-line flex border-b">
        {(Object.keys(tabs) as Tab[]).map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 py-3 font-semibold ${
              tab === id ? 'text-brand border-brand border-b-2' : 'text-ink-muted'
            }`}
          >
            {tabs[id]}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={tabs[tab]}>
        {fixtures.isError && !fixtures.data ? (
          <p role="alert" className="text-wicket">
            Couldn’t load the matches. Check your connection.
          </p>
        ) : tab === 'fixtures' ? (
          <FixturesTab tournament={t} isOwner={isOwner} canEdit={canEdit} />
        ) : tab === 'table' ? (
          <PointsTables tournament={t} tables={tables} canEdit={canEdit} />
        ) : (
          <TeamsTab tournament={t} isOwner={canEdit} />
        )}
      </div>
      {isOwner && list.length > 0 && (
        <FinishTournament
          tournament={t}
          remaining={list.filter((f) => f.status !== 'completed').length}
        />
      )}
    </>
  );
}

/** Finishing stops changes and names the champions; it can be reopened. */
function FinishTournament({
  tournament: t,
  remaining,
}: {
  tournament: TournamentDetails;
  remaining: number;
}) {
  const online = useOnline();
  const update = useUpdateTournament(t.id);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finished = t.status === 'completed';

  const change = () => {
    if (!finished && !confirm) return setConfirm(true);
    setError(null);
    update.mutate(
      { status: finished ? 'live' : 'completed' },
      {
        onSuccess: () => setConfirm(false),
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };

  return (
    <section aria-label="Finish" className="border-line flex flex-col gap-2 border-t pt-4">
      {confirm && !finished && (
        <p className="text-sm">
          {remaining > 0 &&
            `${remaining === 1 ? '1 match has' : `${remaining} matches have`} no result yet. `}
          Finishing locks the results and the table. You can reopen it later.
        </p>
      )}
      <FormError message={error} />
      <button
        type="button"
        onClick={change}
        disabled={!online || update.isPending}
        className="border-line rounded-button border px-4 py-3 font-semibold disabled:opacity-60"
      >
        {finished ? 'Reopen tournament' : confirm ? 'Tap again to finish' : 'Finish tournament'}
      </button>
    </section>
  );
}

function rulesText(t: TournamentDetails): string {
  const p = t.rules.points;
  const rounds =
    t.stage?.rounds === 2 ? 'Everyone plays everyone twice' : 'Everyone plays everyone once';
  const preset = Object.values(RULES_PRESET_LABEL).find((l) => t.rules.name.startsWith(l.title));
  return `${rounds} · win ${p.win}, tie ${p.tie}, no result ${p.noResult}${
    preset ? '' : ` · ${t.rules.name}`
  }`;
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

function FixturesTab({
  tournament: t,
  isOwner,
  canEdit,
}: {
  tournament: TournamentDetails;
  isOwner: boolean;
  canEdit: boolean;
}) {
  const fixtures = useFixtures(t.id);
  const addFixtures = useAddFixtures(t.id);
  const online = useOnline();
  const [error, setError] = useState<string | null>(null);
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';

  if (fixtures.isPending) return <p className="text-ink-muted">Loading fixtures…</p>;
  const list = fixtures.data ?? [];
  const nextNumber = Math.max(0, ...list.map((f) => f.match_number ?? 0)) + 1;
  const planned = t.stage
    ? leagueFixtures(
        t.teams.map((team) => team.id),
        t.stage.rounds,
      )
    : [];

  const liveNow = list.filter((f) => f.status === 'live');
  const card = (f: Fixture) => (
    <FixtureCard
      key={f.id}
      tournamentId={t.id}
      fixture={f}
      names={{ home: teamName(f.home_team_id), away: teamName(f.away_team_id) }}
      isOwner={isOwner}
      canEdit={canEdit}
    />
  );

  const generate = () => {
    if (!t.stage) return;
    setError(null);
    addFixtures.mutate(
      { stageId: t.stage.id, fixtures: planned },
      { onError: (cause) => setError(tournamentErrorMessage(cause, 'add the fixtures')) },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {list.length === 0 && (
        <section className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
          {t.teams.length < 2 ? (
            <p className="text-ink-muted">Add at least two teams to make fixtures.</p>
          ) : (
            <>
              <p>
                {t.teams.length} teams: {planned.length} matches in{' '}
                {Math.max(0, ...planned.map((f) => f.round))} rounds.
              </p>
              {canEdit && (
                <PrimaryButton
                  type="button"
                  onClick={generate}
                  disabled={!online || addFixtures.isPending}
                >
                  {addFixtures.isPending ? 'Making fixtures…' : 'Make fixtures'}
                </PrimaryButton>
              )}
            </>
          )}
          <FormError message={error} />
        </section>
      )}

      {liveNow.length > 0 && (
        <section aria-label="Live now" className="flex flex-col gap-2">
          <h2 className="text-boundary text-sm font-semibold">● Live now</h2>
          <ul className="flex flex-col gap-2">{liveNow.map(card)}</ul>
        </section>
      )}
      {byRound(list.filter((f) => f.status !== 'live')).map(([round, fixturesInRound]) => (
        <section key={round} aria-label={`Round ${round}`} className="flex flex-col gap-2">
          <h2 className="text-ink-muted text-sm font-semibold">Round {round}</h2>
          <ul className="flex flex-col gap-2">{fixturesInRound.map(card)}</ul>
        </section>
      ))}

      {canEdit && list.length > 0 && t.stage && (
        <AddFixture tournament={t} stageId={t.stage.id} nextNumber={nextNumber} />
      )}
    </div>
  );
}

function fixtureStatus(f: Fixture): string {
  if (f.status === 'completed') return 'Result';
  if (f.status === 'live') return 'Live';
  if (f.toss) return 'Toss done';
  return 'Not started';
}

function FixtureCard({
  tournamentId,
  fixture: f,
  names,
  isOwner,
  canEdit,
}: {
  tournamentId: string;
  fixture: Fixture;
  names: { home: string; away: string };
  isOwner: boolean;
  canEdit: boolean;
}) {
  const online = useOnline();
  const update = useUpdateFixture(tournamentId);
  const remove = useRemoveFixture(tournamentId);
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [when, setWhen] = useState(localFromIso(f.scheduled_at));
  const [ground, setGround] = useState(f.ground ?? '');
  const [error, setError] = useState<string | null>(null);
  const started = f.toss !== null;
  const played = (f.state?.innings.length ?? 0) > 0;
  const result = f.state?.result ?? null;
  const scores = teamScores({ ...names, state: f.state });

  const save = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    update.mutate(
      { id: f.id, scheduledAt: isoFromLocal(when), ground },
      {
        onSuccess: () => setEditing(false),
        onError: (cause) => setError(tournamentErrorMessage(cause)),
      },
    );
  };

  return (
    <li className="bg-surface border-line rounded-card flex flex-col gap-2 border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-ink-muted text-sm">Match {f.match_number}</span>
        <span className="text-ink-muted text-sm">{fixtureStatus(f)}</span>
      </div>
      <p className="font-semibold">
        {names.home} v {names.away}
      </p>
      {scores.map((score, i) => (
        <p key={i} className="font-score tabular-nums">
          {score}
        </p>
      ))}
      {result && <p className="text-score font-semibold">{resultText(result, rosterOf(names))}</p>}
      <p className="text-ink-muted text-sm">
        {whenText(f.scheduled_at)}
        {f.ground && ` · ${f.ground}`}
      </p>

      {recording ? (
        <RecordResult fixture={f} names={names} onClose={() => setRecording(false)} />
      ) : editing ? (
        <form
          onSubmit={save}
          aria-label={`Edit match ${f.match_number}`}
          className="flex flex-col gap-3"
          noValidate
        >
          <TextField
            label="Date and time"
            type="datetime-local"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
          />
          <TextField
            label="Ground"
            value={ground}
            onChange={(event) => setGround(event.target.value)}
            autoComplete="off"
          />
          <FormError message={error} />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="border-line rounded-button border px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <PrimaryButton type="submit" disabled={!online || update.isPending}>
              Save
            </PrimaryButton>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          {isOwner && started ? (
            <Link to={`/matches/${f.id}`} className="text-brand font-semibold">
              Open match
            </Link>
          ) : played ? (
            <Link to={`/m/${f.id}`} className="text-brand font-semibold">
              {result ? 'Scorecard' : 'Watch live'}
            </Link>
          ) : (
            canEdit &&
            !result && (
              <Link
                to={`/tournaments/${tournamentId}/fixtures/${f.id}/start`}
                className="text-brand font-semibold"
              >
                Start match
              </Link>
            )
          )}
          {canEdit && !played && !result && (
            <button
              type="button"
              onClick={() => setRecording(true)}
              className="text-ink-muted font-semibold"
            >
              Not played?
            </button>
          )}
          {canEdit && offFieldResult(f.state) && <UndoResult fixture={f} />}
          {canEdit && !started && !result && (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-ink-muted font-semibold"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={!online || remove.isPending}
                onClick={() => {
                  if (!confirmRemove) return setConfirmRemove(true);
                  remove.mutate(f.id, {
                    onError: (cause) => setError(tournamentErrorMessage(cause, 'remove it')),
                  });
                }}
                className="text-wicket font-semibold disabled:opacity-60"
              >
                {confirmRemove ? 'Tap again to remove' : 'Remove'}
              </button>
            </>
          )}
          {!editing && <FormError message={error} />}
        </div>
      )}
    </li>
  );
}

function AddFixture({
  tournament: t,
  stageId,
  nextNumber,
}: {
  tournament: TournamentDetails;
  stageId: string;
  nextNumber: number;
}) {
  const online = useOnline();
  const addFixtures = useAddFixtures(t.id);
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [round, setRound] = useState('1');
  const [error, setError] = useState<string | null>(null);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!home || !away) return setError('Pick both teams.');
    if (home === away) return setError('Pick two different teams.');
    const roundNumber = Number(round);
    if (!Number.isInteger(roundNumber) || roundNumber < 1) return setError('Round: 1 or more.');
    setError(null);
    addFixtures.mutate(
      { stageId, fixtures: [{ home, away, round: roundNumber, matchNumber: nextNumber }] },
      {
        onSuccess: () => {
          setHome('');
          setAway('');
        },
        onError: (cause) => setError(tournamentErrorMessage(cause, 'add the match')),
      },
    );
  };

  const select = (label: string, value: string, onChange: (id: string) => void) => (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
      >
        <option value="">Choose a team</option>
        {t.teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      onSubmit={add}
      aria-label="Add a match"
      className="bg-surface-muted rounded-card flex flex-col gap-3 p-4"
      noValidate
    >
      <h2 className="font-semibold">Add a match</h2>
      {select('Home team', home, setHome)}
      {select('Away team', away, setAway)}
      <TextField
        label="Round"
        inputMode="numeric"
        value={round}
        onChange={(event) => setRound(event.target.value)}
      />
      <FormError message={error} />
      <button
        type="submit"
        disabled={!online || addFixtures.isPending}
        className="text-brand self-start font-semibold disabled:opacity-60"
      >
        + Add match
      </button>
    </form>
  );
}

// ─── Teams and squads ────────────────────────────────────────────────────────

function TeamsTab({ tournament: t, isOwner }: { tournament: TournamentDetails; isOwner: boolean }) {
  const fixtures = useFixtures(t.id);
  const playing = new Set((fixtures.data ?? []).flatMap((f) => [f.home_team_id, f.away_team_id]));

  return (
    <div className="flex flex-col gap-4">
      {t.teams.length === 0 && <p className="text-ink-muted">No teams yet.</p>}
      <ul className="flex flex-col gap-2">
        {t.teams.map((team) => (
          <TeamCard
            key={team.id}
            tournament={t}
            team={team}
            isOwner={isOwner}
            hasFixtures={playing.has(team.id)}
          />
        ))}
      </ul>
      {isOwner && <AddTeam tournament={t} />}
    </div>
  );
}

function TeamCard({
  tournament: t,
  team,
  isOwner,
  hasFixtures,
}: {
  tournament: TournamentDetails;
  team: TournamentDetails['teams'][number];
  isOwner: boolean;
  hasFixtures: boolean;
}) {
  const [open, setOpen] = useState(false);
  const removeTeam = useRemoveTeam(t.id);
  const online = useOnline();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <li className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{team.name}</span>
        <span className="text-ink-muted text-sm">
          {team.squad.length} {team.squad.length === 1 ? 'player' : 'players'}
        </span>
      </div>
      {!open && team.squad.length > 0 && (
        <p className="text-ink-muted text-sm">{team.squad.map((p) => p.name).join(', ')}</p>
      )}
      {isOwner && (
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="text-brand font-semibold"
          >
            {open ? 'Done' : 'Edit squad'}
          </button>
          {!hasFixtures && (
            <button
              type="button"
              disabled={!online || removeTeam.isPending}
              onClick={() => {
                if (!confirmRemove) return setConfirmRemove(true);
                removeTeam.mutate(team.id, {
                  onError: (cause) => setError(tournamentErrorMessage(cause, 'remove the team')),
                });
              }}
              className="text-wicket font-semibold disabled:opacity-60"
            >
              {confirmRemove ? 'Tap again to remove' : 'Remove team'}
            </button>
          )}
        </div>
      )}
      <FormError message={error} />
      {open && <SquadEditor tournament={t} teamId={team.id} />}
    </li>
  );
}

/** Tick the team's players who play in this tournament. */
function SquadEditor({ tournament: t, teamId }: { tournament: TournamentDetails; teamId: string }) {
  const team = useTeam(teamId);
  const setPlayer = useSetSquadPlayer(t.id);
  const online = useOnline();
  const [error, setError] = useState<string | null>(null);
  // Ticks show straight away; they fall back to the saved state if saving fails.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const saved = new Set(t.teams.find((x) => x.id === teamId)?.squad.map((p) => p.id));
  const inSquad = (playerId: string) => ticked[playerId] ?? saved.has(playerId);
  const otherTeam = (playerId: string) =>
    t.rules.oneTeamPerPlayer
      ? t.teams.find((x) => x.id !== teamId && x.squad.some((p) => p.id === playerId))
      : undefined;

  if (team.isPending) return <p className="text-ink-muted">Loading squad…</p>;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">Plays in this tournament</legend>
      {(team.data?.squad ?? []).map((player) => {
        const elsewhere = otherTeam(player.id);
        return (
          <label key={player.id} className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={inSquad(player.id)}
              disabled={!online || elsewhere !== undefined}
              onChange={(event) => {
                const checked = event.target.checked;
                setError(null);
                setTicked((current) => ({ ...current, [player.id]: checked }));
                setPlayer.mutate(
                  { teamId, playerId: player.id, inSquad: checked },
                  {
                    onError: (cause) => setError(tournamentErrorMessage(cause)),
                    onSettled: () => setTicked(({ [player.id]: _settled, ...rest }) => rest),
                  },
                );
              }}
              className="size-5"
            />
            <span>
              {player.name}
              {elsewhere && (
                <span className="text-ink-muted text-sm"> · plays for {elsewhere.name}</span>
              )}
            </span>
          </label>
        );
      })}
      <p className="text-ink-muted text-sm">
        New players are added to the team on the{' '}
        <Link to={`/teams/${teamId}`} className="text-brand font-semibold">
          team page
        </Link>
        .
      </p>
      <FormError message={error} />
    </fieldset>
  );
}

function AddTeam({ tournament: t }: { tournament: TournamentDetails }) {
  const auth = useAuth();
  const ownerId = auth.status === 'signedIn' ? auth.user.id : '';
  const teams = useMyTeams(ownerId);
  const addTeams = useAddTeams();
  const online = useOnline();
  const [teamId, setTeamId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const entered = new Set(t.teams.map((team) => team.id));
  const available = (teams.data ?? []).filter((team) => !entered.has(team.id));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!teamId) return setError('Choose a team.');
    setError(null);
    try {
      const squads = await fetchTeamSquads([teamId]);
      const existing = t.teams.flatMap((team) =>
        team.squad.map((p) => ({ teamId: team.id, playerId: p.id })),
      );
      const plan = squadPlan(squads, t.rules.oneTeamPerPlayer, existing);
      await addTeams.mutateAsync({
        tournamentId: t.id,
        teamIds: [teamId],
        groupId: t.stage?.groupId ?? null,
        squad: plan.rows,
      });
      setTeamId('');
      if (plan.skipped.length > 0) {
        setError(
          `${plan.skipped.length === 1 ? '1 player was' : `${plan.skipped.length} players were`} left out: already in another team’s squad.`,
        );
      }
    } catch (cause) {
      setError(tournamentErrorMessage(cause, 'add the team'));
    }
  };

  return (
    <form
      onSubmit={(event) => void add(event)}
      aria-label="Add a team to the tournament"
      className="bg-surface-muted rounded-card flex flex-col gap-3 p-4"
      noValidate
    >
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Add a team
        <select
          value={teamId}
          onChange={(event) => setTeamId(event.target.value)}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">Choose one of your teams</option>
          {available.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name} ({team.squadSize})
            </option>
          ))}
        </select>
      </label>
      <FormError message={error} />
      <button
        type="submit"
        disabled={!online || addTeams.isPending}
        className="text-brand self-start font-semibold disabled:opacity-60"
      >
        + Add team
      </button>
      <p className="text-ink-muted text-sm">
        New teams are made on the{' '}
        <Link to="/teams" className="text-brand font-semibold">
          Teams
        </Link>{' '}
        page.
      </p>
    </form>
  );
}
