import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, parseTournamentRules } from '@cricoraa/schema';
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
  type PlaceSource,
} from '../src/knockout';
import { rankAcross, standings, type StandingsMatch, type StandingsRow } from '../src/standings';
import type { MatchResult } from '../src/types';

const rules = getTournamentRulesPreset('standard');
const bracket = { format: 'bracket' as const, thirdPlace: false };

const text = (s: PlaceSource) =>
  s.type === 'entrant' ? `${s.entrant}` : `${s.type === 'winner' ? 'W' : 'L'}-${s.match}`;
const listed = (matches: KnockoutMatch[]) =>
  matches.map((m) => `${m.key}: ${text(m.home)} v ${text(m.away)}`);

/** A finished table in this order: each team beat every team below it. */
function table(...teams: string[]): StandingsRow[] {
  const matches = teams.flatMap((home, i) =>
    teams.slice(i + 1).map((away, j): StandingsMatch => ({
      id: `${home}-${away}-${j}`,
      teams: { home, away },
      result: { kind: 'win', winner: 'home', margin: { type: 'runs', runs: 1 } },
      nrr: { home: null, away: null },
      boundaries: { home: 0, away: 0 },
    })),
  );
  return standings(rules, teams, matches);
}
const row = (teamId: string, over: Partial<StandingsRow>): StandingsRow => ({
  ...table(teamId, 'x')[0]!,
  teamId,
  ...over,
});

describe('the bracket', () => {
  it('2, 4 and 8 teams: the first and second can only meet in the final', () => {
    expect(listed(knockoutMatches(2, bracket))).toEqual(['F: 1 v 2']);
    expect(listed(knockoutMatches(4, bracket))).toEqual([
      'SF1: 1 v 4',
      'SF2: 2 v 3',
      'F: W-SF1 v W-SF2',
    ]);
    expect(listed(knockoutMatches(8, bracket))).toEqual([
      'QF1: 1 v 8',
      'QF2: 4 v 5',
      'QF3: 2 v 7',
      'QF4: 3 v 6',
      'SF1: W-QF1 v W-QF2',
      'SF2: W-QF3 v W-QF4',
      'F: W-SF1 v W-SF2',
    ]);
  });

  it('a match for third place comes before the final', () => {
    expect(listed(knockoutMatches(4, { ...bracket, thirdPlace: true }))).toEqual([
      'SF1: 1 v 4',
      'SF2: 2 v 3',
      '3P: L-SF1 v L-SF2',
      'F: W-SF1 v W-SF2',
    ]);
  });

  it('uneven numbers: the first entrants skip the first round', () => {
    expect(listed(knockoutMatches(3, bracket))).toEqual(['SF1: 2 v 3', 'F: 1 v W-SF1']);
    expect(knockoutMatches(3, bracket)[0]!.number).toBeNull();
    expect(listed(knockoutMatches(6, bracket))).toEqual([
      'QF1: 4 v 5',
      'QF2: 3 v 6',
      'SF1: 1 v W-QF1',
      'SF2: 2 v W-QF2',
      'F: W-SF1 v W-SF2',
    ]);
  });

  it.each(Array.from({ length: 15 }, (_, i) => i + 2))(
    '%i teams: everyone enters once and all but one are knocked out',
    (n) => {
      const matches = knockoutMatches(n, bracket);
      expect(matches).toHaveLength(n - 1);
      const entered = matches
        .flatMap((m) => [m.home, m.away])
        .flatMap((s) => (s.type === 'entrant' ? [s.entrant] : []));
      expect(entered.sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      // Every match but the final feeds exactly one later match.
      const feeds = matches
        .flatMap((m) => [m.home, m.away])
        .flatMap((s) => (s.type === 'winner' ? [s.match] : []));
      expect(feeds.sort()).toEqual(
        matches
          .map((m) => m.key)
          .filter((k) => k !== 'F')
          .sort(),
      );
    },
  );

  it('playoffs: the top two get a second chance, and need exactly four teams', () => {
    expect(listed(knockoutMatches(4, { format: 'playoffs', thirdPlace: false }))).toEqual([
      'Q1: 1 v 2',
      'E: 3 v 4',
      'Q2: L-Q1 v W-E',
      'F: W-Q1 v W-Q2',
    ]);
    expect(() => knockoutMatches(5, { format: 'playoffs', thirdPlace: false })).toThrow();
    expect(() => knockoutMatches(1, bracket)).toThrow();
    expect(() => knockoutMatches(17, bracket)).toThrow();
  });
});

describe('who meets whom', () => {
  const firstMatches = (groupCount: number, perGroup: number, bestNext = 0) => {
    const places = throughPlaces(groupCount, { perGroup, bestNext });
    const matches = knockoutMatches(places.length, bracket);
    const entrants = knockoutEntrants(places, matches);
    const name = (s: PlaceSource) => {
      if (s.type !== 'entrant') return text(s);
      const p = entrants[s.entrant - 1]!;
      return p.type === 'next' ? `N${p.rank}` : `${'ABCDEFGH'[p.group]}${p.position}`;
    };
    return matches.map((m) => `${name(m.home)} v ${name(m.away)}`);
  };

  it('two groups: winners meet the other group’s runners-up', () => {
    expect(firstMatches(2, 2).slice(0, 2)).toEqual(['A1 v B2', 'B1 v A2']);
    expect(firstMatches(2, 1)).toEqual(['A1 v B1']);
  });

  it.each([
    [2, 4],
    [3, 2],
    [4, 2],
    [8, 2],
    [4, 4],
    [2, 3],
  ])('%i groups, top %i: no first match within a group', (groups, perGroup) => {
    for (const match of firstMatches(groups, perGroup)) {
      const m = /^([A-H])\d v ([A-H])\d$/.exec(match);
      if (m) expect(m[1]).not.toBe(m[2]);
    }
  });

  it('every place enters once, with the best next-placed teams last', () => {
    const places = throughPlaces(3, { perGroup: 2, bestNext: 2 });
    expect(places).toHaveLength(8);
    expect(places.slice(-2)).toEqual([
      { type: 'next', rank: 1 },
      { type: 'next', rank: 2 },
    ]);
    const entrants = knockoutEntrants(places, knockoutMatches(8, bracket));
    expect(new Set(entrants.map((p) => JSON.stringify(p))).size).toBe(8);
  });
});

describe('going through', () => {
  it('fills the places from the tables', () => {
    const tables = [table('a1', 'a2', 'a3'), table('b1', 'b2', 'b3')];
    const places = throughPlaces(2, { perGroup: 2, bestNext: 0 });
    expect(qualifiers(rules, tables, places)).toEqual({
      teams: ['a1', 'b1', 'a2', 'b2'],
      level: [],
    });
  });

  it('ranks the next-placed teams on points, then the tie-breakers except head-to-head', () => {
    const thirds = [
      row('a3', { points: 2, played: 3, nrr: 0.1 }),
      row('b3', { points: 2, played: 3, nrr: 0.5 }),
      row('c3', { points: 4, played: 3, nrr: -2 }),
    ];
    expect(rankAcross(rules, thirds).map((r) => r.teamId)).toEqual(['c3', 'b3', 'a3']);
  });

  it('groups of different sizes: points per match, so more matches is no advantage', () => {
    const rows = [
      row('big', { points: 4, played: 4, nrr: 0 }),
      row('small', { points: 4, played: 3, nrr: -1 }),
    ];
    expect(rankAcross(rules, rows).map((r) => r.teamId)).toEqual(['small', 'big']);
  });

  it('doesn’t change the tables it ranks', () => {
    const rows = [row('a', { points: 2, played: 2 }), row('b', { points: 2, played: 2 })];
    const before = structuredClone(rows);
    rankAcross(rules, rows);
    expect(rows).toEqual(before);
  });

  it('leaves a place open when nothing separates the teams, until lots are drawn', () => {
    const tables = [table('a1', 'a2'), table('b1', 'b2')];
    const places = throughPlaces(2, { perGroup: 1, bestNext: 1 });
    expect(qualifiers(rules, tables, places)).toEqual({
      teams: ['a1', 'b1', null],
      level: [['a2', 'b2']],
    });
    expect(qualifiers(rules, tables, places, { draws: [['b2', 'a2']] }).teams[2]).toBe('b2');
  });

  it('leaves both places open when two teams share one in their group', () => {
    const shared = standings(rules, ['a', 'b', 'c'], []);
    const places = throughPlaces(1, { perGroup: 2, bestNext: 0 });
    expect(qualifiers(rules, [shared], places).teams).toEqual([null, null]);
  });

  it('a group with too few teams leaves its place open', () => {
    const places = throughPlaces(2, { perGroup: 3, bestNext: 0 });
    const tables = [table('a1', 'a2', 'a3'), table('b1', 'b2')];
    expect(qualifiers(rules, tables, places).teams).toEqual(['a1', 'b1', 'a2', 'b2', 'a3', null]);
  });

  it('spreads teams over new groups evenly, keeping old groups apart', () => {
    const places = throughPlaces(4, { perGroup: 2, bestNext: 0 });
    const teams = places.map((place) => ({
      teamId: place.type === 'group' ? `${'abcd'[place.group]}${place.position}` : '',
      place,
    }));
    expect(spreadIntoGroups(teams, 2)).toEqual([
      ['a1', 'c1', 'b2', 'd2'],
      ['b1', 'd1', 'a2', 'c2'],
    ]);
    expect(spreadIntoGroups(teams, 3).map((g) => g.length)).toEqual([3, 3, 2]);
  });
});

describe('after a knockout match', () => {
  const teams = { home: 'a', away: 'b' };
  const ranks = new Map([
    ['a', 2],
    ['b', 1],
  ]);
  const win: MatchResult = {
    kind: 'win',
    winner: 'away',
    margin: { type: 'awarded', reason: 'walkover' },
  };
  const higher = { ifTied: 'higherPlaced', ifNoResult: 'higherPlaced' } as const;

  it('the winner goes on, however the match was won', () => {
    expect(knockoutOutcome(win, teams, higher, ranks)).toEqual({
      winner: 'b',
      loser: 'a',
      by: 'result',
    });
  });

  it('tied or rained off: the team placed higher, if that is the rule', () => {
    for (const result of [{ kind: 'tie' }, { kind: 'noResult' }] as const) {
      expect(knockoutOutcome(result, teams, higher, ranks)).toEqual({
        winner: 'b',
        loser: 'a',
        by: 'higherPlaced',
      });
      const ask = { ifTied: 'organizer', ifNoResult: 'organizer' } as const;
      expect(knockoutOutcome(result, teams, ask, ranks)).toBeNull();
    }
  });

  it('the organizer decides when neither was placed higher', () => {
    expect(knockoutOutcome({ kind: 'noResult' }, teams, higher)).toBeNull();
    const level = new Map([
      ['a', 1],
      ['b', 1],
    ]);
    expect(knockoutOutcome({ kind: 'noResult' }, teams, higher, level)).toBeNull();
  });

  it('places: every group winner above every runner-up, then the better record', () => {
    const ranks2 = placedRank(rules, [table('a1', 'a2', 'a3'), table('b1', 'b2')]);
    // Both won everything: a1 2 from 2, b1 1 from 1, level per match with no NRR between them.
    expect(ranks2.get('a1')).toBe(1);
    expect(ranks2.get('b1')).toBe(1);
    // a2 won one of two, b2 none of one.
    expect(ranks2.get('a2')).toBe(3);
    expect(ranks2.get('b2')).toBe(4);
    expect(ranks2.get('a3')).toBe(5);
  });

  it('later matches fill as results come in', () => {
    const outcomes = new Map<string, KnockoutOutcome | null>([
      ['SF1', { winner: 'a', loser: 'd', by: 'result' }],
      ['SF2', null],
    ]);
    const entrants = ['a', 'b', null];
    expect(teamInPlace({ type: 'entrant', entrant: 2 }, entrants, outcomes)).toBe('b');
    expect(teamInPlace({ type: 'entrant', entrant: 3 }, entrants, outcomes)).toBeNull();
    expect(teamInPlace({ type: 'winner', match: 'SF1' }, entrants, outcomes)).toBe('a');
    expect(teamInPlace({ type: 'loser', match: 'SF1' }, entrants, outcomes)).toBe('d');
    expect(teamInPlace({ type: 'winner', match: 'SF2' }, entrants, outcomes)).toBeNull();
    expect(teamInPlace({ type: 'winner', match: 'QF1' }, entrants, outcomes)).toBeNull();
  });

  it('rules without a draw of lots leave level teams to the organizer', () => {
    const noLots = parseTournamentRules({ schemaVersion: 1, name: 'x', tieBreakers: ['nrr'] });
    const rows = [row('a', { points: 2, played: 2 }), row('b', { points: 2, played: 2 })];
    expect(rankAcross(noLots, rows).map((r) => r.position)).toEqual([1, 1]);
  });
});
