import { useState, type FormEvent, type ReactNode } from 'react';
import { useOnline } from '../../lib/use-online';
import { describeConditions } from '../matches/setup';
import { FormError, PrimaryButton, TextField } from '../teams/fields';
import {
  tournamentErrorMessage,
  useAddFixtures,
  type Fixture,
  type TournamentDetails,
} from './api';
import {
  currentStage,
  goingThrough,
  knockoutNote,
  knockoutView,
  suggestedGroups,
  type GoingThrough,
} from './bracket';
import { fixtureContext } from './calculator';
import { FIXTURE_LIST, FixtureCard } from './FixtureCard';
import { GroupList, PlaceTeams, UnlockTeams } from './Groups';
import { KnockoutSection } from './KnockoutSection';
import { DrawOfLots, drawKey } from './PointsTable';
import { groupsProblem, knockoutRounds, leagueText, teamsInto, throughText } from './structure';
import { carriedOver, levelTeams, type GroupTable } from './table';
import { byRound, leagueFixtures, type FixtureRow } from './tournament-form';
import { WhatTheyNeed } from './WhatTheyNeed';

type Stage = TournamentDetails['stages'][number];

/** Every stage's matches: the stage being played first, then what is to come, then what is over. */
export function FixturesTab({
  tournament: t,
  fixtures,
  tables,
  isOwner,
  canEdit,
  onPlaceTeams,
}: {
  tournament: TournamentDetails;
  fixtures: Fixture[];
  tables: GroupTable[];
  isOwner: boolean;
  canEdit: boolean;
  onPlaceTeams: () => void;
}) {
  const nextNumber = Math.max(0, ...fixtures.map((f) => f.match_number ?? 0)) + 1;
  const views = t.stages.map((stage, i) =>
    stage.kind === 'knockout' ? knockoutView(t, i, fixtures, tables) : null,
  );
  const teamOf = (id: string) => t.teams.find((team) => team.id === id);
  const teamName = (id: string) => teamOf(id)?.name ?? 'Team';
  const groupName = new Map(
    t.stages
      .filter((stage) => stage.groups.length > 1)
      .flatMap((stage) => stage.groups.map((g) => [g.id, g.name])),
  );

  const card = (f: Fixture) => {
    const index = t.stages.findIndex((stage) => stage.id === f.stage_id);
    const match = views[index]?.matches.find((m) => m.fixture?.id === f.id);
    const group = f.group_id ? groupName.get(f.group_id) : undefined;
    const ctx = f.toss === null ? fixtureContext(t, fixtures, f) : null;
    return (
      <FixtureCard
        key={f.id}
        tournamentId={t.id}
        fixture={f}
        names={{ home: teamName(f.home_team_id), away: teamName(f.away_team_id) }}
        teams={{ home: teamOf(f.home_team_id), away: teamOf(f.away_team_id) }}
        label={match?.label ?? group ?? null}
        knockout={match !== undefined}
        note={match ? knockoutNote(match, t.stages[index - 1]?.name ?? null, teamName) : null}
        needs={ctx && <WhatTheyNeed ctx={ctx} teamName={teamName} />}
        isOwner={isOwner}
        canEdit={canEdit}
      />
    );
  };

  const section = (stage: Stage, i: number) => {
    const view = views[i];
    return view ? (
      <KnockoutSection
        key={stage.id}
        tournament={t}
        stageIndex={i}
        view={view}
        tables={tables}
        nextNumber={nextNumber}
        canEdit={canEdit}
        header={<StageHeader tournament={t} index={i} left={view.from?.left ?? 0} />}
        card={card}
      />
    ) : (
      <LeagueSection
        key={stage.id}
        tournament={t}
        index={i}
        fixtures={fixtures}
        tables={tables}
        nextNumber={nextNumber}
        canEdit={canEdit}
        card={card}
        onPlaceTeams={onPlaceTeams}
      />
    );
  };

  const liveNow = fixtures.filter((f) => f.status === 'live');
  const current = currentStage(t, fixtures, tables);
  return (
    <div className="flex flex-col gap-6">
      {liveNow.length > 0 && (
        <section aria-label="Live now" className="flex flex-col gap-2">
          <h2 className="text-boundary text-sm font-semibold">● Live now</h2>
          <ul className={FIXTURE_LIST}>{liveNow.map(card)}</ul>
        </section>
      )}
      {t.stages.slice(current).map((stage, i) => section(stage, current + i))}
      {t.stages
        .slice(0, current)
        .map((stage, i) => (
          <details key={stage.id}>
            <summary className="text-brand cursor-pointer py-2 font-semibold">
              {stage.name}: matches and results
            </summary>
            <div className="mt-2">{section(stage, i)}</div>
          </details>
        ))
        .reverse()}
    </div>
  );
}

/** What a stage is, and who gets there. */
function StageHeader({
  tournament: t,
  index,
  left,
}: {
  tournament: TournamentDetails;
  index: number;
  /** Matches still to finish in the stage before. */
  left: number;
}) {
  const stage = t.stages[index]!;
  const previous = t.stages[index - 1];
  const placed = new Set(stage.groups.flatMap((g) => g.teamIds)).size;
  const teams = stage.entrants.length || placed || teamsInto(t.stages, index, t.teams.length);
  return (
    <header className="flex flex-col gap-1">
      <h2 className="text-lg font-bold">{stage.name}</h2>
      {teams >= 2 && !(stage.kind === 'league' && stage.settings.carryOver) && (
        <p className="text-sm">
          {stage.kind === 'knockout'
            ? knockoutRounds(teams, stage.settings)
            : leagueText(stage.groups.length, stage.rounds, teams)}
        </p>
      )}
      {stage.ownConditions && (
        <p className="text-ink-muted text-sm">{describeConditions(stage.ownConditions)}</p>
      )}
      {previous && (
        <p className="text-ink-muted text-sm">
          {teams} teams from {previous.name}: {throughText(previous)}.
          {left > 0 && ` ${left === 1 ? '1 match' : `${left} matches`} to go there.`}
        </p>
      )}
    </header>
  );
}

/** A league or a round of groups: place the teams, make the matches, play them. */
function LeagueSection({
  tournament: t,
  index,
  fixtures: all,
  tables,
  nextNumber,
  canEdit,
  card,
  onPlaceTeams,
}: {
  tournament: TournamentDetails;
  index: number;
  /** Every stage's matches: earlier results can carry over into this one. */
  fixtures: Fixture[];
  tables: GroupTable[];
  nextNumber: number;
  canEdit: boolean;
  card: (f: Fixture) => ReactNode;
  onPlaceTeams: () => void;
}) {
  const stage = t.stages[index]!;
  const fixtures = all.filter((f) => f.stage_id === stage.id);
  const from = index > 0 ? goingThrough(t, index, tables) : null;
  const placed = stage.groups.flatMap((g) => g.teamIds);
  const [placing, setPlacing] = useState(false);
  const carried = carriedOver(t, index, placed, all);
  const met = (a: string, b: string) =>
    carried.some((f) => [f.home_team_id, f.away_team_id].every((id) => id === a || id === b));
  const toMake = leagueFixtures(stage.groups, stage.rounds, nextNumber, met);

  const start = () => {
    if (index === 0) {
      return (
        <MakeFixtures
          tournament={t}
          stage={stage}
          teams={t.teams.length}
          toMake={toMake}
          canEdit={canEdit}
          onPlaceTeams={onPlaceTeams}
        />
      );
    }
    if (canEdit && from?.done && (placing || placed.length === 0)) {
      return (
        <PlaceQualified
          tournament={t}
          index={index}
          from={from}
          tables={tables}
          onSaved={() => setPlacing(false)}
        />
      );
    }
    if (placed.length === 0) return null;
    return (
      <>
        <GroupList tournament={t} stage={stage} />
        {canEdit && from?.done && (
          <button
            type="button"
            onClick={() => setPlacing(true)}
            className="text-brand self-start font-semibold"
          >
            Change who goes through
          </button>
        )}
        <MakeFixtures
          tournament={t}
          stage={stage}
          teams={placed.length}
          toMake={toMake}
          canEdit={canEdit}
        />
      </>
    );
  };

  return (
    <section aria-label={stage.name} className="flex flex-col gap-5">
      {t.stages.length > 1 && <StageHeader tournament={t} index={index} left={from?.left ?? 0} />}
      {fixtures.length === 0 && start()}
      {byRound(fixtures.filter((f) => f.status !== 'live')).map(([round, inRound]) => (
        <section key={round} aria-label={`Round ${round}`} className="flex flex-col gap-2">
          <h3 className="text-ink-muted text-sm font-semibold">Round {round}</h3>
          <ul className={FIXTURE_LIST}>{inRound.map(card)}</ul>
        </section>
      ))}
      {canEdit && fixtures.length > 0 && (
        <AddFixture tournament={t} stage={stage} nextNumber={nextNumber} />
      )}
      {canEdit && index > 0 && fixtures.length > 0 && (
        <UnlockTeams stageId={stage.id} fixtures={fixtures} what="who goes through" />
      )}
    </section>
  );
}

/** The stage before is over: the teams that went through, in their new groups. */
function PlaceQualified({
  tournament: t,
  index,
  from,
  tables,
  onSaved,
}: {
  tournament: TournamentDetails;
  index: number;
  from: GoingThrough;
  tables: GroupTable[];
  onSaved: () => void;
}) {
  const stage = t.stages[index]!;
  const previous = t.stages[index - 1]!;
  const teamName = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  const saved = Object.fromEntries(
    stage.groups.flatMap((g) => g.teamIds.map((id) => [id, g.id] as const)),
  );
  const suggested = suggestedGroups(
    from,
    stage.groups.map((g) => g.id),
  );
  return (
    <div className="flex flex-col gap-4">
      {levelTeams(previous.id, tables, from.qualifiers).map((teams) => (
        <DrawOfLots
          key={drawKey(teams)}
          tournament={t}
          teams={teams.map((id) => ({ id, name: teamName(id) }))}
          canEdit
        />
      ))}
      <PlaceTeams
        // A corrected result or a draw of lots changes who goes through.
        key={JSON.stringify(suggested)}
        tournament={t}
        stage={stage}
        initial={Object.keys(saved).length > 0 ? saved : suggested}
        optional
        intro={`${previous.name} is over. Check who goes through and into which group, then save.`}
        onSaved={onSaved}
      />
    </div>
  );
}

function MakeFixtures({
  tournament: t,
  stage,
  teams,
  toMake,
  canEdit,
  onPlaceTeams,
}: {
  tournament: TournamentDetails;
  stage: Stage;
  /** Teams in this stage. */
  teams: number;
  toMake: FixtureRow[];
  canEdit: boolean;
  onPlaceTeams?: () => void;
}) {
  const online = useOnline();
  const addFixtures = useAddFixtures(t.id);
  const [error, setError] = useState<string | null>(null);
  const grouped = stage.groups.length > 1;
  const toPlace = grouped ? groupsProblem(stage.groups, teams) : null;
  const rounds = Math.max(0, ...toMake.map((f) => f.round));

  const generate = () => {
    setError(null);
    addFixtures.mutate(
      { stageId: stage.id, fixtures: toMake },
      { onError: (cause) => setError(tournamentErrorMessage(cause, 'add the fixtures')) },
    );
  };

  return (
    <div className="bg-surface border-line rounded-card flex flex-col gap-3 border p-4">
      {teams < 2 ? (
        <p className="text-ink-muted">Add at least two teams to make fixtures.</p>
      ) : toPlace ? (
        <>
          <p>{toPlace}</p>
          {canEdit && onPlaceTeams && (
            <PrimaryButton type="button" onClick={onPlaceTeams}>
              Put teams in groups
            </PrimaryButton>
          )}
        </>
      ) : toMake.length === 0 ? (
        <p>These teams have all met, and those results carry over. There is nothing to play.</p>
      ) : (
        <>
          <p>
            {teams} teams{grouped && ` in ${stage.groups.length} groups`}: {toMake.length}{' '}
            {toMake.length === 1 ? 'match' : 'matches'} in {rounds}{' '}
            {rounds === 1 ? 'round' : 'rounds'}.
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
    </div>
  );
}

function AddFixture({
  tournament: t,
  stage,
  nextNumber,
}: {
  tournament: TournamentDetails;
  stage: Stage;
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
      {
        stageId: stage.id,
        fixtures: [{ home, away, round: roundNumber, matchNumber: nextNumber }],
      },
      {
        onSuccess: () => {
          setHome('');
          setAway('');
        },
        onError: (cause) => setError(tournamentErrorMessage(cause, 'add the match')),
      },
    );
  };

  const inStage = new Set(stage.groups.flatMap((g) => g.teamIds));
  // Teams meet others in their own group only.
  const opponents = stage.groups.find((g) => g.teamIds.includes(home))?.teamIds;
  const select = (
    label: string,
    value: string,
    onChange: (id: string) => void,
    allowed: (id: string) => boolean = () => true,
  ) => (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
      >
        <option value="">Choose a team</option>
        {t.teams
          .filter((team) => inStage.has(team.id) && allowed(team.id))
          .map((team) => (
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
      {select('Home team', home, (id) => {
        setHome(id);
        // An away team from another group would be left selected but not listed.
        if (!stage.groups.some((g) => g.teamIds.includes(id) && g.teamIds.includes(away))) {
          setAway('');
        }
      })}
      {select('Away team', away, setAway, (id) => !opponents || opponents.includes(id))}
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
