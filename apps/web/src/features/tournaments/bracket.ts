import {
  knockoutEntrants,
  knockoutMatches,
  knockoutOutcome,
  placedRank,
  qualifiers,
  spreadIntoGroups,
  teamInPlace,
  throughPlaces,
  type KnockoutMatch,
  type KnockoutOutcome,
  type KnockoutRound,
  type Place,
  type PlaceSource,
  type Qualifiers,
} from '@cricoraa/engine';
import type { SavedStage } from './structure';
import type { GroupTable, TableFixture, TableTournament } from './table';

/** What the later stages need from a tournament (a part of `TournamentDetails`). */
export type BracketTournament = Omit<TableTournament, 'stages'> & {
  champion_team_id: string | null;
  teams: { id: string; name: string }[];
  stages: (SavedStage & {
    /** Teams confirmed for a knockout, in entry order. */
    entrants: string[];
    planned: PlannedDate[];
  })[];
};
export type PlannedDate = { key: string; scheduledAt: string | null; ground: string | null };
export type BracketFixture = TableFixture & { stage_id: string | null; bracket_key: string | null };

const ROUND_NAME: Record<KnockoutRound, string> = {
  last16: 'Round of 16, match',
  quarterFinal: 'Quarter-final',
  semiFinal: 'Semi-final',
  thirdPlace: 'Third-place match',
  final: 'Final',
  qualifier1: 'Qualifier 1',
  eliminator: 'Eliminator',
  qualifier2: 'Qualifier 2',
};
export const matchLabel = (m: Pick<KnockoutMatch, 'round' | 'number'>) =>
  m.number === null ? ROUND_NAME[m.round] : `${ROUND_NAME[m.round]} ${m.number}`;

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** "Winner Group A", "Runner-up Group B", "2nd in League", "Best next-placed team". */
export function placeText(place: Place, previous: Pick<SavedStage, 'name' | 'groups'>): string {
  if (place.type === 'next') {
    return place.rank === 1
      ? 'Best next-placed team'
      : `${ordinal(place.rank)} best next-placed team`;
  }
  if (previous.groups.length === 1) return `${ordinal(place.position)} in ${previous.name}`;
  const group = previous.groups[place.group]?.name ?? 'group';
  if (place.position === 1) return `Winner ${group}`;
  if (place.position === 2) return `Runner-up ${group}`;
  return `${ordinal(place.position)} ${group}`;
}

export type GoingThrough = {
  /** The places that go through, in order. Only places a team can take. */
  places: Place[];
  /** Every match of the stage before is over. */
  done: boolean;
  /** Matches still to finish in the stage before. */
  left: number;
  /** Who would go through now; empty places until the stage before is over. */
  qualifiers: Qualifiers;
};

/** Who goes from the stage before into this one. `null` for the first stage. */
export function goingThrough(
  t: BracketTournament,
  stageIndex: number,
  tables: readonly GroupTable[],
  arrange: (places: Place[]) => Place[] = (places) => places,
): GoingThrough | null {
  const previous = t.stages[stageIndex - 1];
  if (!previous || previous.kind === 'knockout') return null;
  const { through } = previous.settings;
  const placed = previous.groups.some((g) => g.teamIds.length > 0);
  const bigEnough = previous.groups.filter((g) => g.teamIds.length > through.perGroup).length;
  const places = arrange(
    throughPlaces(previous.groups.length, through).filter(
      (p) =>
        !placed ||
        (p.type === 'group'
          ? previous.groups[p.group]!.teamIds.length >= p.position
          : p.rank <= bigEnough),
    ),
  );
  const own = previous.groups.map((g) => tables.find((table) => table.groupId === g.id));
  const done = own.every((table) => table && table.played > 0 && table.remaining === 0);
  return {
    places,
    done,
    left: own.reduce((sum, table) => sum + (table?.remaining ?? 0), 0),
    qualifiers: done
      ? qualifiers(
          t.rules,
          own.map((table) => table!.rows),
          places,
          { draws: t.draws },
        )
      : { teams: places.map(() => null), level: [] },
  };
}

/** The teams going through, spread over this stage's groups: a start for the organizer. */
export function suggestedGroups(
  from: GoingThrough,
  groupIds: readonly string[],
): Record<string, string> {
  const teams = from.places.flatMap((place, i) => {
    const teamId = from.qualifiers.teams[i];
    return teamId ? [{ teamId, place }] : [];
  });
  const placement: Record<string, string> = {};
  for (const [g, ids] of spreadIntoGroups(teams, groupIds.length).entries()) {
    for (const id of ids) placement[id] = groupIds[g]!;
  }
  return placement;
}

export type BracketSide = { teamId: string | null; text: string };
export type BracketMatch<F> = {
  key: string;
  label: string;
  match: KnockoutMatch;
  home: BracketSide;
  away: BracketSide;
  fixture: F | null;
  planned: PlannedDate | null;
  outcome: KnockoutOutcome | null;
  /** Both matches it waits for are over, so the organizer can confirm its teams. */
  ready: boolean;
};

export type KnockoutView<F> = {
  /** Why there is no bracket yet, e.g. too few teams. */
  problem: string | null;
  matches: BracketMatch<F>[];
  /** Entry order, with where each comes from. */
  entrants: { text: string; suggested: string | null }[];
  from: GoingThrough | null;
  /** The organizer confirmed the teams and the first matches are made. */
  confirmed: boolean;
  /** The final is over, but nobody won it: the organizer decides. */
  undecidedFinal: boolean;
  champion: string | null;
};

/** The whole knockout as far as it is known. */
export function knockoutView<F extends BracketFixture>(
  t: BracketTournament,
  stageIndex: number,
  fixtures: readonly F[],
  tables: readonly GroupTable[],
): KnockoutView<F> {
  const stage = t.stages[stageIndex]!;
  if (stage.kind !== 'knockout') throw new Error('Not a knockout stage');
  const own = fixtures.filter((f) => f.stage_id === stage.id && f.bracket_key !== null);
  const confirmed = own.length > 0 && stage.entrants.length > 0;
  const unarranged = goingThrough(t, stageIndex, tables);
  const count = confirmed ? stage.entrants.length : (unarranged?.places.length ?? t.teams.length);

  const problem =
    stage.settings.format === 'playoffs' && count !== 4
      ? `Playoffs need exactly 4 teams; there are ${count}.`
      : count < 2
        ? 'A knockout needs at least two teams.'
        : count > 16
          ? `A knockout takes up to 16 teams; there are ${count}.`
          : null;
  if (problem) {
    return {
      problem,
      matches: [],
      entrants: [],
      from: unarranged,
      confirmed,
      undecidedFinal: false,
      champion: null,
    };
  }

  const specs = knockoutMatches(count, stage.settings);
  const from = goingThrough(t, stageIndex, tables, (places) => knockoutEntrants(places, specs));
  const previous = t.stages[stageIndex - 1];
  const entrants = Array.from({ length: count }, (_, i) => {
    const place = from?.places[i];
    return {
      text: place && previous ? placeText(place, previous) : `Team ${i + 1}`,
      suggested: from?.qualifiers.teams[i] ?? null,
    };
  });
  const ranks = previous
    ? placedRank(
        t.rules,
        tables.filter((table) => table.stageId === previous.id).map((table) => table.rows),
        { draws: t.draws },
      )
    : new Map<string, number>();

  const labels = new Map(specs.map((m) => [m.key, matchLabel(m)]));
  const outcomes = new Map<string, KnockoutOutcome | null>();
  const finished = new Set<string>();
  const teams = confirmed ? stage.entrants : [];
  const name = (id: string) => t.teams.find((team) => team.id === id)?.name ?? 'Team';
  const side = (source: PlaceSource, teamId: string | null): BracketSide => ({
    teamId,
    text: teamId
      ? name(teamId)
      : source.type === 'entrant'
        ? entrants[source.entrant - 1]!.text
        : `${source.type === 'winner' ? 'Winner' : 'Loser'} ${labels.get(source.match)}`,
  });

  const matches = specs.map((match): BracketMatch<F> => {
    const fixture = own.find((f) => f.bracket_key === match.key) ?? null;
    // The teams the organizer confirmed, even if an earlier result was corrected since.
    const home = fixture?.home_team_id ?? teamInPlace(match.home, teams, outcomes);
    const away = fixture?.away_team_id ?? teamInPlace(match.away, teams, outcomes);
    const result = fixture?.state?.result ?? null;
    const outcome =
      fixture && result
        ? knockoutOutcome(
            result,
            { home: fixture.home_team_id, away: fixture.away_team_id },
            stage.settings,
            ranks,
          )
        : null;
    const known = (source: PlaceSource) =>
      source.type === 'entrant' ? confirmed : finished.has(source.match);
    const ready = !fixture && known(match.home) && known(match.away);
    outcomes.set(match.key, outcome);
    if (result) finished.add(match.key);
    return {
      key: match.key,
      label: matchLabel(match),
      match,
      home: side(match.home, home),
      away: side(match.away, away),
      fixture,
      planned: stage.planned.find((p) => p.key === match.key) ?? null,
      outcome,
      ready,
    };
  });
  const final = matches.at(-1)!;
  const undecidedFinal = Boolean(final.fixture?.state?.result) && final.outcome === null;
  return {
    problem: null,
    matches,
    entrants,
    from,
    confirmed,
    undecidedFinal,
    champion: final.outcome?.winner ?? (undecidedFinal ? t.champion_team_id : null),
  };
}

/** Who goes through, when the result of a knockout match alone doesn't say it. */
export function knockoutNote(
  match: BracketMatch<BracketFixture>,
  previousStage: string | null,
  teamName: (id: string) => string,
): string | null {
  if (!match.fixture?.state?.result || match.match.round === 'thirdPlace') return null;
  const final = match.match.round === 'final';
  if (match.outcome?.by === 'higherPlaced') {
    const where = previousStage ? `placed higher in ${previousStage}` : 'placed higher';
    return `${teamName(match.outcome.winner)} ${final ? 'win the final' : 'go through'}: ${where}.`;
  }
  if (match.outcome) return null;
  return final ? 'The final had no winner.' : 'No winner: the organizer decides who goes through.';
}

/**
 * The stage being played: the last one that has matches, or whose teams can be confirmed now
 * because the stage before is over.
 */
export function currentStage(
  t: BracketTournament,
  fixtures: readonly BracketFixture[],
  tables: readonly GroupTable[],
): number {
  return t.stages.reduce(
    (current, stage, i) =>
      fixtures.some((f) => f.stage_id === stage.id) || goingThrough(t, i, tables)?.done
        ? i
        : current,
    0,
  );
}

/** The champions of a finished tournament, or `null` while they aren't settled. */
export function champion(
  t: BracketTournament,
  fixtures: readonly BracketFixture[],
  tables: readonly GroupTable[],
): string | null {
  const last = t.stages.at(-1);
  if (t.status !== 'completed' || !last) return null;
  if (last.kind === 'knockout') {
    return knockoutView(t, t.stages.length - 1, fixtures, tables).champion;
  }
  const deciding = tables.filter((table) => table.stageId === last.id);
  if (deciding.length !== 1) return null;
  const top = deciding[0]!.rows[0];
  return top && top.played > 0 && !top.levelWithNext ? top.teamId : null;
}
