import { lazy, Suspense, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { HiddenNotice } from '../../components/HiddenNotice';
import { PAGE } from '../../components/page';
import { TeamBadge } from '../../components/TeamBadge';
import { imageUrl } from '../../lib/images';
import { DESKTOP, useMediaQuery } from '../../lib/use-media-query';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import { ShareLink, tournamentUrl } from '../live/ShareLiveLink';
import { describeConditions } from '../matches/setup';
import { ownedTeams, useMyTeams, useTeam } from '../teams/api';
import { suggestShortName } from '../teams/team-form';
import { FormError, OfflineNotice } from '../teams/fields';
import {
  canEditTournamentSquad,
  fetchTeamSquads,
  tournamentAccounts,
  tournamentErrorMessage,
  useAddTeams,
  useFixtures,
  useFixtureUpdates,
  useRemoveTeam,
  useSetSquadPlayer,
  useSetSquadsFinal,
  useTournament,
  useUpdateTournament,
  type Fixture,
  type TournamentDetails,
} from './api';
import { champion } from './bracket';
import { FixturesTab } from './FixturesTab';
import { ballText, datesText, RULES_PRESET_LABEL, STATUS_LABEL } from './labels';
import { Groups } from './Groups';
import { HandOverTournament } from './HandOverTournament';
import { PointsTables } from './PointsTable';
import { overview } from './overview';
import { groupTables } from './table';
import { sameNameElsewhere, squadPlan } from './tournament-form';
import { LastSquadChoice } from './LastSquadChoice';

// The stats engine and leaderboards load when they are first shown: the public page opens
// faster on a phone without them (plans/lists-squads-and-speed.md, PR 7).
const StatsTab = lazy(() => import('./StatsTab').then((m) => ({ default: m.StatsTab })));
const TopRunScorers = lazy(() => import('./StatsTab').then((m) => ({ default: m.TopRunScorers })));

type Tab = 'fixtures' | 'table' | 'stats' | 'teams';

/** The organizer's page for a tournament. Anyone else signed in sees it read-only. */
export function TournamentPage() {
  const { tournamentId = '' } = useParams();
  const auth = useAuth();
  const tournament = useTournament(tournamentId);
  const location = useLocation();
  const state = location.state as { skipped?: number; tab?: Tab } | null;
  const skipped = state?.skipped ?? 0;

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
    <main className={PAGE}>
      <TournamentView tournament={t} isOwner={isOwner} initialTab={state?.tab}>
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
  initialTab = 'fixtures',
  children,
}: {
  tournament: TournamentDetails;
  isOwner: boolean;
  /** A team page sends its managers straight to the Teams tab to pick their squad. */
  initialTab?: Tab;
  children?: ReactNode;
}) {
  const auth = useAuth();
  const userId = auth.status === 'signedIn' ? auth.user.id : null;
  const fixtures = useFixtures(t.id);
  const list = useMemo(() => fixtures.data ?? [], [fixtures.data]);
  useFixtureUpdates(t.id, list);
  const tables = useMemo(() => groupTables(t, list), [t, list]);
  const [tab, setTab] = useState<Tab>(initialTab);
  // On a computer the table sits beside the fixtures, so it needs no tab of its own.
  const desktop = useMediaQuery(DESKTOP);
  const current: Tab = desktop && tab === 'table' ? 'fixtures' : tab;
  const sideTable = desktop && tables.length > 0;
  // A finished tournament is read-only until it is reopened.
  const canEdit = isOwner && t.status !== 'completed';
  const dates = datesText(t.starts_on, t.ends_on);
  const winnerId = champion(t, list, tables);
  const winner = t.teams.find((team) => team.id === winnerId);
  const liveCount = list.filter((f) => f.status === 'live').length;
  const tabs: Record<Tab, string> = {
    fixtures: 'Fixtures',
    table: tables.length > 1 ? 'Tables' : 'Table',
    stats: 'Stats',
    teams: `Teams (${t.teams.length})`,
  };
  // A straight knockout has no points table.
  const shown = (Object.keys(tabs) as Tab[]).filter(
    (id) => id !== 'table' || (tables.length > 0 && !sideTable),
  );

  return (
    <>
      {t.hidden_pages && <HiddenNotice page={t.hidden_pages} what="tournament" />}
      {/* A TV-style header band in Broadcast; elsewhere the panel is the page. */}
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-3 overflow-hidden">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-56 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        {t.banner_path && (
          <img
            src={imageUrl(t.banner_path)}
            alt=""
            className="rounded-card relative aspect-3/1 w-full object-cover"
          />
        )}
        <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-4">
              {t.logo_path ? (
                <img
                  src={imageUrl(t.logo_path)}
                  alt=""
                  className="size-16 shrink-0 object-contain lg:size-20"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="bg-accent text-accent-ink cut font-display flex size-16 shrink-0 items-center justify-center text-2xl font-extrabold lg:size-20 lg:text-3xl"
                >
                  {suggestShortName(t.name).slice(0, 3)}
                </span>
              )}
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className="flex flex-wrap items-center gap-3">
                  <span className="bg-accent text-accent-ink font-display px-2.5 py-0.5 text-sm font-bold tracking-widest uppercase">
                    {STATUS_LABEL[t.status]}
                  </span>
                  {liveCount > 0 && (
                    <span className="font-display text-panel-wicket flex items-center gap-1.5 text-sm font-bold tracking-widest uppercase">
                      <span aria-hidden="true" className="bg-panel-wicket size-2 rounded-full" />
                      {liveCount} live now
                    </span>
                  )}
                </p>
                <h1 className="font-display text-3xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
                  {t.name}
                </h1>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              {t.organizer_name && <p className="text-sm">Organized by {t.organizer_name}</p>}
              <p className="text-panel-muted text-sm">
                {[dates, t.ground, describeConditions(t.playing_conditions), ballText(t.ball_type)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-panel-muted text-sm">{rulesText(t)}</p>
              {canEdit && (
                <div className="flex gap-4 text-sm font-semibold">
                  <Link to={`/tournaments/${t.id}/details`} className="text-panel-brand">
                    Edit details
                  </Link>
                  <Link to={`/tournaments/${t.id}/structure`} className="text-panel-brand">
                    Change structure
                  </Link>
                  {t.visibility === 'public' && !t.hidden_pages && (
                    <Link to={`/t/${t.slug}/poster`} className="text-panel-brand">
                      QR poster
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
          {t.visibility === 'public' && !t.hidden_pages && (
            <ShareLink
              url={tournamentUrl(t.slug)}
              what="tournamentLink"
              text={`${t.name}: fixtures, live scores and points table`}
              label="Share"
              className="bg-brand text-brand-ink rounded-button cut font-display self-start px-5 py-2 text-base font-bold tracking-wide uppercase lg:self-center"
            />
          )}
        </div>
      </header>
      <Notes heading="Prizes" text={t.prizes} />
      <Notes heading="Rules and notes" text={t.rules_notes} />
      {children}
      {winner && (
        <div className="bg-surface border-line rounded-card flex items-center justify-center gap-3 border p-4">
          <TeamBadge team={winner} size="lg" />
          <p>
            Champions: <strong className="text-score text-lg">{winner.name}</strong>
          </p>
        </div>
      )}
      {t.status === 'completed' && (
        <Link
          to={`/t/${t.slug}/summary`}
          className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
        >
          Tournament summary and awards
        </Link>
      )}

      <OverviewCards tournament={t} fixtures={list} isOwner={isOwner} />

      <div role="tablist" aria-label="Tournament" className="border-line flex border-b">
        {shown.map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={current === id}
            onClick={() => setTab(id)}
            className={`font-display flex-1 border-b-[3px] py-3 text-lg font-bold tracking-wide uppercase ${
              current === id ? 'text-ink border-brand' : 'text-ink-muted border-transparent'
            }`}
          >
            {tabs[id]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        aria-label={tabs[current]}
        className={current === 'fixtures' ? undefined : 'lg:max-w-4xl'}
      >
        {fixtures.isError && !fixtures.data ? (
          <p role="alert" className="text-wicket">
            Couldn’t load the matches. Check your connection.
          </p>
        ) : fixtures.isPending ? (
          <p className="text-ink-muted">Loading fixtures…</p>
        ) : current === 'fixtures' ? (
          <div className="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
            <FixturesTab
              tournament={t}
              fixtures={list}
              tables={tables}
              isOwner={isOwner}
              canEdit={canEdit}
              onPlaceTeams={() => setTab('teams')}
            />
            {sideTable && (
              <aside aria-label="Points table" className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">{tabs.table}</h2>
                <PointsTables tournament={t} tables={tables} canEdit={canEdit} />
                <Suspense fallback={null}>
                  <TopRunScorers tournament={t} fixtures={list} />
                </Suspense>
              </aside>
            )}
          </div>
        ) : current === 'table' ? (
          <PointsTables tournament={t} tables={tables} canEdit={canEdit} />
        ) : current === 'stats' ? (
          <Suspense fallback={<p className="text-ink-muted">Loading stats…</p>}>
            <StatsTab tournament={t} fixtures={list} canEdit={canEdit} />
          </Suspense>
        ) : (
          <TeamsTab tournament={t} isOwner={canEdit} userId={userId} />
        )}
      </div>
      {isOwner && list.length > 0 && (
        <FinishTournament
          tournament={t}
          remaining={list.filter((f) => f.status !== 'completed').length}
          unplayed={t.stages
            .filter((stage) => !list.some((f) => f.stage_id === stage.id))
            .map((stage) => stage.name)}
        />
      )}
      {isOwner && <HandOverTournament tournament={t} />}
    </>
  );
}

/**
 * The tournament at a glance, on tablets and computers (ADR 0020): matches played, the live
 * match, and for the organizer what still needs doing today and whether squads are final.
 */
function OverviewCards({
  tournament: t,
  fixtures,
  isOwner,
}: {
  tournament: TournamentDetails;
  fixtures: Fixture[];
  isOwner: boolean;
}) {
  if (fixtures.length === 0) return null;
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  const o = overview(fixtures, teamName, new Date());
  const card = 'bg-surface border-line rounded-card flex flex-col gap-1 border px-4 py-3';
  const figure = 'font-score text-2xl font-semibold';
  return (
    <section
      aria-label="At a glance"
      className="hidden gap-3 md:grid md:grid-cols-2 lg:grid-cols-4"
    >
      <div className={card}>
        <span className="text-ink-muted text-sm">Matches played</span>
        <span className={figure}>
          {o.played} <span className="text-ink-muted text-base font-medium">of {o.total}</span>
        </span>
      </div>
      {o.live ? (
        <Link
          to={`/m/${o.live.fixtureId}`}
          className="bg-panel text-panel-ink border-accent rounded-card flex flex-col gap-1 border-l-4 px-4 py-3"
        >
          <span className="font-display text-panel-wicket text-sm font-bold tracking-widest uppercase">
            Live now · <span className="text-panel-muted">{o.live.title}</span>
          </span>
          <span className="font-display text-2xl font-extrabold tabular-nums">
            {o.live.score ?? 'Toss done'}
          </span>
        </Link>
      ) : (
        <div className={card}>
          <span className="text-ink-muted text-sm">Live now</span>
          <span className={`${figure} text-ink-muted`}>No match</span>
        </div>
      )}
      {isOwner && (
        <div className={card}>
          <span className="text-ink-muted text-sm">Scorers to set today</span>
          <span className={`${figure} ${o.scorersToSet > 0 ? 'text-extra' : ''}`}>
            {o.scorersToSet > 0 ? o.scorersToSet : 'All set'}
          </span>
        </div>
      )}
      {isOwner && (
        <div className={card}>
          <span className="text-ink-muted text-sm">Squads</span>
          <span className={figure}>{t.squads_final_at ? 'Final' : 'Open'}</span>
        </div>
      )}
    </section>
  );
}

/** The organizer's own words, with their line breaks. Folded, so fixtures stay near the top. */
function Notes({ heading, text }: { heading: string; text: string | null }) {
  if (!text) return null;
  return (
    <details className="bg-surface border-line rounded-card border px-4 py-3">
      <summary className="cursor-pointer font-semibold">{heading}</summary>
      <p className="mt-2 text-sm wrap-break-word whitespace-pre-line">{text}</p>
    </details>
  );
}

/** Finishing stops changes and names the champions; it can be reopened. */
function FinishTournament({
  tournament: t,
  remaining,
  unplayed,
}: {
  tournament: TournamentDetails;
  remaining: number;
  /** Stages without a match yet. */
  unplayed: string[];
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
          {unplayed.length > 0 && `No matches yet: ${unplayed.join(', ')}. `}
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
  const [first] = t.stages;
  if (first?.kind === 'knockout') return 'Straight knockout';
  const rounds =
    t.stages.length > 1
      ? t.stages.map((stage) => stage.name).join(' → ')
      : first && first.groups.length > 1
        ? `${first.groups.length} groups`
        : `Everyone plays everyone ${first?.rounds === 2 ? 'twice' : 'once'}`;
  const preset = Object.values(RULES_PRESET_LABEL).find((l) => t.rules.name.startsWith(l.title));
  return `${rounds} · win ${p.win}, tie ${p.tie}, no result ${p.noResult}${
    preset ? '' : ` · ${t.rules.name}`
  }`;
}

// ─── Teams and squads ────────────────────────────────────────────────────────

function TeamsTab({
  tournament: t,
  isOwner,
  userId,
}: {
  tournament: TournamentDetails;
  isOwner: boolean;
  userId: string | null;
}) {
  const fixtures = useFixtures(t.id);
  // A team that skips a knockout's first round has no match yet, but is in it.
  const playing = new Set([
    ...(fixtures.data ?? []).flatMap((f) => [f.home_team_id, f.away_team_id]),
    ...t.stages.flatMap((stage) => stage.entrants),
  ]);
  const [first] = t.stages;
  const inFirst = (fixtures.data ?? []).filter((f) => f.stage_id === first?.id);

  return (
    <div className="flex flex-col gap-4">
      {t.teams.length === 0 && <p className="text-ink-muted">No teams yet.</p>}
      {isOwner && t.teams.length > 0 && <SquadsFinal tournament={t} />}
      {first && first.groups.length > 1 && fixtures.data && (
        <Groups tournament={t} stage={first} fixtures={inFirst} canEdit={isOwner} />
      )}
      <ul className="flex flex-col gap-2">
        {t.teams.map((team) => (
          <TeamCard
            key={team.id}
            tournament={t}
            team={team}
            isOwner={isOwner}
            canEditSquad={canEditTournamentSquad(t, team, userId)}
            squadsFinalForTeam={
              t.squads_final_at !== null &&
              userId !== null &&
              userId !== t.owner_id &&
              (team.owner_id === userId || team.captainAccountId === userId)
            }
            hasFixtures={playing.has(team.id)}
          />
        ))}
      </ul>
      {isOwner &&
        (first?.kind === 'knockout' && inFirst.length > 0 ? (
          <p className="text-ink-muted text-sm">
            The knockout is made, so no more teams can enter. Change who plays under Fixtures.
          </p>
        ) : (
          <AddTeam tournament={t} hasMatches={inFirst.length > 0} />
        ))}
    </div>
  );
}

function TeamCard({
  tournament: t,
  team,
  isOwner,
  canEditSquad,
  squadsFinalForTeam,
  hasFixtures,
}: {
  tournament: TournamentDetails;
  team: TournamentDetails['teams'][number];
  isOwner: boolean;
  /** The organizer, or the team's owner or captain until squads are final. */
  canEditSquad: boolean;
  /** This user manages the team, but the organizer has marked squads final. */
  squadsFinalForTeam: boolean;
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
        <span className="flex min-w-0 items-center gap-3">
          <TeamBadge team={team} />
          <span>
            <span className="font-semibold">{team.name}</span>
            {team.home_ground && (
              <span className="text-ink-muted block text-sm">{team.home_ground}</span>
            )}
          </span>
        </span>
        <span className="text-ink-muted shrink-0 text-sm">
          {team.squad.length} {team.squad.length === 1 ? 'player' : 'players'}
        </span>
      </div>
      {!open && team.squad.length > 0 && (
        <p className="text-ink-muted text-sm">
          {team.squad.map((p) => (p.id === team.captainId ? `${p.name} (c)` : p.name)).join(', ')}
        </p>
      )}
      {squadsFinalForTeam && (
        <p className="text-ink-muted text-sm">
          Squads are final. Ask the organizer to change yours.
        </p>
      )}
      {(isOwner || canEditSquad) && (
        <div className="flex flex-wrap gap-4">
          {canEditSquad && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="text-brand font-semibold"
            >
              {open ? 'Done' : 'Edit squad'}
            </button>
          )}
          {isOwner && !hasFixtures && (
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

/**
 * Until squads are final, each team's owner and captain pick their own tournament squad. Once
 * final, only the organizer changes them, so late changes go through one person.
 */
function SquadsFinal({ tournament: t }: { tournament: TournamentDetails }) {
  const online = useOnline();
  const setFinal = useSetSquadsFinal(t.id);
  const [error, setError] = useState<string | null>(null);
  const final = t.squads_final_at !== null;
  return (
    <div className="bg-surface-muted rounded-card flex flex-col gap-2 px-4 py-3 text-sm">
      <p>
        {final
          ? 'Squads are final: only you can change them.'
          : 'Each team’s owner and captain can pick their own squad until you mark squads final.'}
      </p>
      <button
        type="button"
        disabled={!online || setFinal.isPending}
        onClick={() => {
          setError(null);
          setFinal.mutate(!final, { onError: (cause) => setError(tournamentErrorMessage(cause)) });
        }}
        className="text-brand self-start font-semibold disabled:opacity-60"
      >
        {final ? 'Let teams change their squads again' : 'Mark squads final'}
      </button>
      <FormError message={error} />
    </div>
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
  // The same record, or another record linked to the same account: the database refuses both.
  const otherTeam = (player: { id: string; profile_id: string | null }) =>
    t.rules.oneTeamPerPlayer
      ? t.teams.find(
          (x) =>
            x.id !== teamId &&
            x.squad.some(
              (p) =>
                p.id === player.id ||
                (player.profile_id !== null && p.profile_id === player.profile_id),
            ),
        )
      : undefined;
  // Typed-in names can't be matched for sure: warn, and let the organizer decide.
  const sameName = (player: { id: string; name: string }) =>
    t.rules.oneTeamPerPlayer ? sameNameElsewhere(t.teams, teamId, player) : [];

  if (team.isPending) return <p className="text-ink-muted">Loading squad…</p>;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">Plays in this tournament</legend>
      {[
        ...(team.data?.squad ?? []),
        // Past players stay listed while they are in this squad, so they can be taken out.
        ...(team.data?.pastPlayers ?? []).filter((player) => saved.has(player.id)),
      ].map((player) => {
        const past = 'leftAt' in player;
        const elsewhere = otherTeam(player);
        const twins = elsewhere || past ? [] : sameName(player);
        return (
          <label key={player.id} className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={inSquad(player.id)}
              disabled={!online || elsewhere !== undefined || (past && !inSquad(player.id))}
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
              {past && <span className="text-ink-muted text-sm"> · past player</span>}
              {twins.length > 0 && (
                <span className="text-ink-muted block text-sm">
                  Same name in the {twins.join(' and ')} {twins.length === 1 ? 'squad' : 'squads'}.
                  Same person? Then tick only one.
                </span>
              )}
            </span>
          </label>
        );
      })}
      <p className="text-ink-muted text-sm">
        Logo, captain, contact and new players are on the{' '}
        <Link to={`/teams/${teamId}`} className="text-brand font-semibold">
          team page
        </Link>
        .
      </p>
      <FormError message={error} />
    </fieldset>
  );
}

function AddTeam({
  tournament: t,
  hasMatches,
}: {
  tournament: TournamentDetails;
  hasMatches: boolean;
}) {
  const auth = useAuth();
  const ownerId = auth.status === 'signedIn' ? auth.user.id : '';
  const teams = useMyTeams(ownerId);
  const addTeams = useAddTeams();
  const online = useOnline();
  const [teamId, setTeamId] = useState('');
  const [fromLastSquad, setFromLastSquad] = useState(true);
  const [groupId, setGroupId] = useState('');
  const [stage] = t.stages;
  const grouped = stage !== undefined && stage.groups.length > 1;
  const [error, setError] = useState<string | null>(null);
  const entered = new Set(t.teams.map((team) => team.id));
  const available = ownedTeams(teams.data).filter((team) => !entered.has(team.id));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!teamId) return setError('Choose a team.');
    const intoGroup = grouped ? groupId : stage?.groups[0]?.id;
    // Before the matches are made, teams can be placed or drawn together later.
    if (!intoGroup && hasMatches) return setError('Choose a group.');
    setError(null);
    try {
      const { squads, accounts } = await fetchTeamSquads([teamId], fromLastSquad, t.id);
      const existing = t.teams.flatMap((team) =>
        team.squad.map((p) => ({ teamId: team.id, playerId: p.id })),
      );
      const plan = squadPlan(
        squads,
        t.rules.oneTeamPerPlayer,
        existing,
        new Map([...tournamentAccounts(t), ...accounts]),
      );
      await addTeams.mutateAsync({
        tournamentId: t.id,
        teamIds: [teamId],
        group: stage && intoGroup ? { stageId: stage.id, groupId: intoGroup } : null,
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
      {grouped && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Group
          <select
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
            className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
          >
            <option value="">{hasMatches ? 'Choose a group' : 'Decide later'}</option>
            {stage.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <LastSquadChoice checked={fromLastSquad} onChange={setFromLastSquad} />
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
