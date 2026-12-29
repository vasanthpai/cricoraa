import { describe, expect, it } from 'vitest';
import { matchContext, playerOfMatch, statusLine, teamLines, type BandState } from './match-band';
import { rosterOf } from './preview';

const inn = (
  battingSide: 'home' | 'away',
  runs: number,
  wickets: number,
  legalBalls: number,
  extra: Partial<BandState['innings'][number]> = {},
): BandState['innings'][number] => ({
  battingSide,
  runs,
  wickets,
  legalBalls,
  target: null,
  ballsLimit: 48,
  superOver: null,
  closed: null,
  ...extra,
});
const state = (innings: BandState['innings'], result: BandState['result'] = null): BandState => ({
  conditions: { ballsPerOver: 6 },
  innings,
  result,
});
const roster = rosterOf({ home: 'Lions', away: 'Tigers' });

describe('score band', () => {
  it('lists both teams before the first ball, home first', () => {
    expect(teamLines(null)).toEqual([
      { side: 'home', score: null, overs: null, batting: false },
      { side: 'away', score: null, overs: null, batting: false },
    ]);
    expect(statusLine(null, roster)).toBeNull();
  });

  it('puts the side that batted first on top and marks who is in', () => {
    const s = state([
      inn('away', 81, 7, 48, { closed: 'overs' }),
      inn('home', 64, 2, 39, { target: 82 }),
    ]);
    expect(teamLines(s)).toEqual([
      { side: 'away', score: '81/7', overs: '8.0', batting: false },
      { side: 'home', score: '64/2', overs: '6.3', batting: true },
    ]);
    expect(statusLine(s, roster)).toBe('Lions need 18 from 9 balls');
  });

  it('says ball for the last one, and leaves out balls when the overs are unlimited', () => {
    expect(statusLine(state([inn('home', 80, 2, 47, { target: 82 })]), roster)).toBe(
      'Lions need 2 from 1 ball',
    );
    expect(
      statusLine(state([inn('home', 80, 2, 47, { target: 82, ballsLimit: null })]), roster),
    ).toBe('Lions need 2 to win');
  });

  it('joins two innings and keeps super overs out of the score', () => {
    const s = state([
      inn('home', 120, 10, 200, { closed: 'allOut', ballsLimit: null }),
      inn('away', 90, 10, 180, { closed: 'allOut', ballsLimit: null }),
      inn('home', 40, 1, 30, { ballsLimit: null }),
      inn('away', 5, 0, 2, { superOver: 1, target: 12, ballsLimit: 6 }),
    ]);
    expect(teamLines(s).map((l) => l.score)).toEqual(['120/10 & 40/1', '90/10']);
    expect(statusLine(s, roster)).toBe('Super over: Tigers need 7 from 4 balls');
  });

  it('gives the result once the match is over, with nobody batting', () => {
    const s = state([inn('home', 85, 3, 48, { closed: 'overs' }), inn('away', 86, 4, 43)], {
      kind: 'win',
      winner: 'away',
      margin: { type: 'wickets', wickets: 6, ballsRemaining: 5 },
    });
    expect(teamLines(s).some((l) => l.batting)).toBe(false);
    expect(statusLine(s, roster)).toBe('Tigers won by 6 wickets with 5 balls left');
  });

  it('names the player of the match once the scorer has', () => {
    const named = {
      ...roster,
      away: { ...roster.away, players: [{ id: 'a1', name: 'Tarun' }] },
    };
    expect(playerOfMatch({}, named)).toBeNull();
    expect(playerOfMatch({ playerOfMatch: 'a1' }, named)).toEqual({
      name: 'Tarun',
      team: 'Tigers',
    });
    // A player no longer in the XI (swapped out by support) is left out, not shown as an id.
    expect(playerOfMatch({ playerOfMatch: 'x9' }, named)).toBeNull();
  });
});

describe('what the match belongs to', () => {
  const cup = { name: 'Sunday Cup', slug: 'sunday-cup', owner_id: 'org' };

  it('links a tournament match to the public tournament page', () => {
    expect(matchContext({ tournamentId: 't1', tournament: cup, userId: null })).toEqual({
      label: 'Sunday Cup',
      to: '/t/sunday-cup',
    });
    expect(matchContext({ tournamentId: 't1', tournament: cup, userId: 'fan' })?.to).toBe(
      '/t/sunday-cup',
    );
  });

  it('sends the organizer to their own tournament page', () => {
    expect(matchContext({ tournamentId: 't1', tournament: cup, userId: 'org' })?.to).toBe(
      '/tournaments/t1',
    );
  });

  it('names a tournament the viewer can’t open without a link, and says quick match otherwise', () => {
    expect(matchContext({ tournamentId: 't1', tournament: null, userId: null })).toEqual({
      label: 'Tournament match',
      to: null,
    });
    expect(matchContext({ tournamentId: null, tournament: null, userId: null })).toEqual({
      label: 'Quick match',
      to: null,
    });
  });
});
