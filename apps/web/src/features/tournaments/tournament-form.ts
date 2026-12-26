import { groupFixtures } from '@cricoraa/engine';
import { SLUG_PATTERN } from './slug';

/** The public link part: "Sunday League 2027" → "sunday-league-2027-k3fz". */
export function slugFor(name: string, suffix: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return [base || 'tournament', suffix].join('-');
}

/** Four random lowercase letters and digits, so two "Sunday League"s get different links. */
export function randomSuffix(random: () => number = Math.random): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(random() * chars.length)]).join('');
}

export { SLUG_PATTERN };

export type DetailsForm = {
  name: string;
  slug: string;
  startsOn: string;
  endsOn: string;
  ground: string;
  visibility: 'public' | 'private';
};

/** Why the details can't be saved yet, by field. Empty when they can. */
export function detailsProblems(d: DetailsForm): Partial<Record<keyof DetailsForm, string>> {
  const problems: Partial<Record<keyof DetailsForm, string>> = {};
  const name = d.name.trim();
  if (!name) problems.name = 'Enter a name.';
  else if (name.length > 80) problems.name = 'Keep the name to 80 characters.';
  if (!SLUG_PATTERN.test(d.slug)) {
    problems.slug = 'Use 3 to 60 lowercase letters, digits and dashes.';
  }
  if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) {
    problems.endsOn = 'The tournament can’t end before it starts.';
  }
  if (d.ground.trim().length > 120) problems.ground = 'Keep the ground to 120 characters.';
  return problems;
}

export type FixtureRow = { home: string; away: string; round: number; matchNumber: number };

/**
 * Every group's fixtures, side by side, numbered on from the fixtures that already exist. Teams
 * that have `met` in a stage whose results carry over don't meet again.
 */
export function leagueFixtures(
  groups: readonly { id: string; teamIds: readonly string[] }[],
  rounds: 1 | 2,
  firstNumber = 1,
  met: (a: string, b: string) => boolean = () => false,
): FixtureRow[] {
  const fixtures = groupFixtures(groups, { rounds }).filter((f) => !met(f.home, f.away));
  // Rounds left empty by teams that don't meet again close up.
  const played = [...new Set(fixtures.map((f) => f.round))].sort((x, y) => x - y);
  return fixtures.map((f, i) => ({
    home: f.home,
    away: f.away,
    round: played.indexOf(f.round) + 1,
    matchNumber: firstNumber + i,
  }));
}

export type SquadEntry = { teamId: string; playerIds: readonly string[] };

/** A team's squad in its latest earlier tournament, and when that tournament was made. */
export type LastSquad = { since: string; playerIds: ReadonlySet<string> };

/** Each team's latest earlier tournament squad, from all its tournament squad rows. */
export function lastTournamentSquads(
  rows: readonly { teamId: string; playerId: string; tournamentId: string; createdAt: string }[],
): Map<string, LastSquad> {
  const latest = new Map<string, { tournamentId: string; createdAt: string }>();
  for (const row of rows) {
    const seen = latest.get(row.teamId);
    if (!seen || row.createdAt > seen.createdAt) latest.set(row.teamId, row);
  }
  const squads = new Map<string, LastSquad>();
  for (const [teamId, { tournamentId, createdAt }] of latest) {
    const playerIds = rows
      .filter((row) => row.teamId === teamId && row.tournamentId === tournamentId)
      .map((row) => row.playerId);
    squads.set(teamId, { since: createdAt, playerIds: new Set(playerIds) });
  }
  return squads;
}

/**
 * Who a team starts a tournament with: its current squad, or with `last`, the players of its
 * last tournament plus everyone who joined the team after it was made, so a new player is never
 * left out. Past players are never in `current`, so they never come back this way.
 */
export function startingSquad(
  current: readonly { playerId: string; addedAt: string }[],
  last: LastSquad | null,
): string[] {
  return current
    .filter((p) => !last || last.playerIds.has(p.playerId) || p.addedAt > last.since)
    .map((p) => p.playerId);
}
export type SquadPlan = {
  rows: { team_id: string; player_id: string }[];
  /** Players left out because they are already in another team's squad. */
  skipped: { playerId: string; teamId: string; keptIn: string }[];
};

/**
 * Tournament squad rows from the teams' squads. With one team per player, a player already
 * registered (`existing`) or in an earlier team of the list stays with that team.
 */
export function squadPlan(
  teams: readonly SquadEntry[],
  oneTeamPerPlayer: boolean,
  existing: readonly { teamId: string; playerId: string }[] = [],
  /** Player record → account. Records linked to one account are one person (as the database). */
  accounts: ReadonlyMap<string, string> = new Map(),
): SquadPlan {
  const person = (playerId: string) => accounts.get(playerId) ?? playerId;
  const teamOf = new Map(existing.map((e) => [person(e.playerId), e.teamId]));
  const plan: SquadPlan = { rows: [], skipped: [] };
  for (const { teamId, playerIds } of teams) {
    for (const playerId of playerIds) {
      const keptIn = teamOf.get(person(playerId));
      if (oneTeamPerPlayer && keptIn !== undefined && keptIn !== teamId) {
        plan.skipped.push({ playerId, teamId, keptIn });
        continue;
      }
      if (keptIn === teamId) continue;
      plan.rows.push({ team_id: teamId, player_id: playerId });
      if (!teamOf.has(person(playerId))) teamOf.set(person(playerId), teamId);
    }
  }
  return plan;
}

/** "  Asha  R. " → "asha r": how two typed-in names are compared. */
export function normalisedName(name: string): string {
  return name.toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Other teams whose tournament squad has a different record with the same name. Without an
 * account the app can't tell whether they are one person, so it only warns (the organizer
 * decides); the database refuses records and accounts that are the same.
 */
export function sameNameElsewhere(
  teams: readonly { id: string; name: string; squad: readonly { id: string; name: string }[] }[],
  teamId: string,
  player: { id: string; name: string },
): string[] {
  const name = normalisedName(player.name);
  return teams
    .filter(
      (team) =>
        team.id !== teamId &&
        team.squad.some((p) => p.id !== player.id && normalisedName(p.name) === name),
    )
    .map((team) => team.name);
}

/** Fixtures grouped by round, in order. */
export function byRound<T extends { round: number | null }>(
  fixtures: readonly T[],
): [number, T[]][] {
  const rounds = new Map<number, T[]>();
  for (const f of fixtures) {
    const round = f.round ?? 0;
    rounds.set(round, [...(rounds.get(round) ?? []), f]);
  }
  return [...rounds].sort(([a], [b]) => a - b);
}

/** A `datetime-local` value (local time) as an ISO string, or `null` when empty. */
export function isoFromLocal(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** An ISO timestamp as a `datetime-local` value in the phone's time zone. */
export function localFromIso(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
