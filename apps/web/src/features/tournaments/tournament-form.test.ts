import { describe, expect, it } from 'vitest';
import {
  byRound,
  detailsProblems,
  isoFromLocal,
  leagueFixtures,
  localFromIso,
  normalisedName,
  randomSuffix,
  sameNameElsewhere,
  slugFor,
  lastTournamentSquads,
  squadPlan,
  startingSquad,
  SLUG_PATTERN,
} from './tournament-form';

describe('tournament links', () => {
  it('makes a readable link with a suffix', () => {
    expect(slugFor('Sunday League 2027', 'k3fz')).toBe('sunday-league-2027-k3fz');
    expect(slugFor('  Gully Cup!! ', 'ab12')).toBe('gully-cup-ab12');
    expect(slugFor('ಕನ್ನಡ ಕಪ್', 'ab12')).toBe('tournament-ab12');
    expect(SLUG_PATTERN.test(slugFor('x'.repeat(100), 'ab12'))).toBe(true);
  });

  it('suffixes are four safe characters', () => {
    let n = 0;
    const suffix = randomSuffix(() => (n++ % 10) / 10);
    expect(suffix).toMatch(/^[a-z2-9]{4}$/);
  });
});

describe('details', () => {
  const ok = {
    name: 'Sunday League',
    slug: 'sunday-league-k3fz',
    startsOn: '2027-01-03',
    endsOn: '2027-02-28',
    ground: '',
    visibility: 'public' as const,
  };

  it('accepts good details', () => {
    expect(detailsProblems(ok)).toEqual({});
  });

  it('names what is wrong', () => {
    expect(detailsProblems({ ...ok, name: ' ', slug: 'Bad Link', endsOn: '2027-01-01' })).toEqual({
      name: 'Enter a name.',
      slug: 'Use 3 to 60 lowercase letters, digits and dashes.',
      endsOn: 'The tournament can’t end before it starts.',
    });
  });
});

describe('league fixtures', () => {
  const four = { id: 'g1', teamIds: ['A', 'B', 'C', 'D'] };

  it('numbers every match and plays everyone once or twice', () => {
    const once = leagueFixtures([four], 1);
    expect(once).toHaveLength(6);
    expect(once.map((f) => f.matchNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(leagueFixtures([four], 2, 10)).toHaveLength(12);
    expect(leagueFixtures([four], 2, 10)[0]!.matchNumber).toBe(10);
  });

  it('leaves out teams that met before, when results carry over', () => {
    const met = (a: string, b: string) => [a, b].sort().join() === 'A,B';
    const fixtures = leagueFixtures([four], 1, 1, met);
    expect(fixtures).toHaveLength(5);
    expect(fixtures.map((f) => f.matchNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(fixtures.some((f) => met(f.home, f.away))).toBe(false);
    // A whole round of teams that met before leaves no gap.
    const [round1] = byRound(leagueFixtures([four], 1));
    const together = (a: string, b: string) =>
      round1![1].some((f) => [f.home, f.away].sort().join() === [a, b].sort().join());
    expect(byRound(leagueFixtures([four], 1, 1, together)).map(([n]) => n)).toEqual([1, 2]);
  });

  it('groups by round', () => {
    const rounds = byRound(leagueFixtures([four], 1));
    expect(rounds.map(([round, list]) => [round, list.length])).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
  });
});

describe('squad plan', () => {
  it('takes every squad player', () => {
    const plan = squadPlan(
      [
        { teamId: 'L', playerIds: ['p1', 'p2'] },
        { teamId: 'T', playerIds: ['p3'] },
      ],
      true,
    );
    expect(plan.rows).toEqual([
      { team_id: 'L', player_id: 'p1' },
      { team_id: 'L', player_id: 'p2' },
      { team_id: 'T', player_id: 'p3' },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it('one team per player: a shared player stays with the first team', () => {
    const plan = squadPlan(
      [
        { teamId: 'L', playerIds: ['p1', 'both'] },
        { teamId: 'T', playerIds: ['both', 'p3'] },
      ],
      true,
    );
    expect(plan.rows.map((r) => `${r.team_id}:${r.player_id}`)).toEqual(['L:p1', 'L:both', 'T:p3']);
    expect(plan.skipped).toEqual([{ playerId: 'both', teamId: 'T', keptIn: 'L' }]);
  });

  it('respects players already registered, and skips ones already in this squad', () => {
    const plan = squadPlan([{ teamId: 'T', playerIds: ['both', 'p3'] }], true, [
      { teamId: 'L', playerId: 'both' },
      { teamId: 'T', playerId: 'p3' },
    ]);
    expect(plan.rows).toEqual([]);
    expect(plan.skipped).toEqual([{ playerId: 'both', teamId: 'T', keptIn: 'L' }]);
  });

  it('with the rule off a player can be in both squads', () => {
    const plan = squadPlan(
      [
        { teamId: 'L', playerIds: ['both'] },
        { teamId: 'T', playerIds: ['both'] },
      ],
      false,
    );
    expect(plan.rows).toHaveLength(2);
  });

  it('one person, one team: two records linked to the same account count as one player', () => {
    const accounts = new Map([
      ['asha-lions', 'asha'],
      ['asha-tigers', 'asha'],
    ]);
    const plan = squadPlan(
      [
        { teamId: 'L', playerIds: ['asha-lions'] },
        { teamId: 'T', playerIds: ['asha-tigers', 'p3'] },
      ],
      true,
      [],
      accounts,
    );
    expect(plan.rows.map((r) => `${r.team_id}:${r.player_id}`)).toEqual(['L:asha-lions', 'T:p3']);
    expect(plan.skipped).toEqual([{ playerId: 'asha-tigers', teamId: 'T', keptIn: 'L' }]);
  });

  it('an account already registered keeps its team', () => {
    const plan = squadPlan(
      [{ teamId: 'T', playerIds: ['asha-tigers'] }],
      true,
      [{ teamId: 'L', playerId: 'asha-lions' }],
      new Map([
        ['asha-lions', 'asha'],
        ['asha-tigers', 'asha'],
      ]),
    );
    expect(plan.rows).toEqual([]);
    expect(plan.skipped).toEqual([{ playerId: 'asha-tigers', teamId: 'T', keptIn: 'L' }]);
  });
});

describe('same name in another squad', () => {
  it('ignores case, dots and spaces', () => {
    expect(normalisedName('  Asha  R. ')).toBe('asha r');
    expect(normalisedName('ASHA R')).toBe('asha r');
  });

  it('finds typed-in players with the same name in other teams’ tournament squads', () => {
    const teams = [
      { id: 'L', name: 'Lions', squad: [{ id: 'a1', name: 'Asha R.', profile_id: null }] },
      { id: 'T', name: 'Tigers', squad: [{ id: 'a2', name: 'Bilal', profile_id: null }] },
      { id: 'E', name: 'Eagles', squad: [{ id: 'a3', name: 'asha r', profile_id: null }] },
    ];
    expect(sameNameElsewhere(teams, 'T', { id: 'x', name: 'Asha R' })).toEqual(['Lions', 'Eagles']);
    // Not the same record, and not the team's own squad.
    expect(sameNameElsewhere(teams, 'L', { id: 'a1', name: 'Asha R.' })).toEqual(['Eagles']);
    expect(sameNameElsewhere(teams, 'T', { id: 'y', name: 'Chetan' })).toEqual([]);
  });
});

describe('fixture times', () => {
  it('round-trips a local date and time', () => {
    const iso = isoFromLocal('2027-01-03T09:30');
    expect(iso).not.toBeNull();
    expect(localFromIso(iso)).toBe('2027-01-03T09:30');
    expect(isoFromLocal('')).toBeNull();
    expect(localFromIso(null)).toBe('');
  });
});

describe('starting from the last tournament squad', () => {
  const rows = [
    { teamId: 'T', playerId: 'a', tournamentId: 'old', createdAt: '2026-01-01T00:00:00Z' },
    { teamId: 'T', playerId: 'b', tournamentId: 'old', createdAt: '2026-01-01T00:00:00Z' },
    { teamId: 'T', playerId: 'a', tournamentId: 'last', createdAt: '2026-06-01T00:00:00Z' },
    { teamId: 'U', playerId: 'z', tournamentId: 'last', createdAt: '2026-06-01T00:00:00Z' },
  ];

  it('takes each team’s latest earlier tournament', () => {
    const last = lastTournamentSquads(rows);
    expect(last.get('T')).toEqual({ since: '2026-06-01T00:00:00Z', playerIds: new Set(['a']) });
    expect(last.get('U')?.playerIds).toEqual(new Set(['z']));
    expect(last.has('V')).toBe(false);
  });

  it('keeps the last squad and everyone who joined since, but not who sat it out', () => {
    const current = [
      { playerId: 'a', addedAt: '2025-12-01T00:00:00Z' },
      { playerId: 'b', addedAt: '2025-12-01T00:00:00Z' },
      { playerId: 'new', addedAt: '2026-07-01T00:00:00Z' },
    ];
    const last = lastTournamentSquads(rows).get('T')!;
    expect(startingSquad(current, last)).toEqual(['a', 'new']);
    expect(startingSquad(current, null)).toEqual(['a', 'b', 'new']);
  });
});
