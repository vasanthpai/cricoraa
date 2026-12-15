import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  parseTournamentRules,
  type MatchEventInput,
  type PlayingConditions,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import {
  aimChoices,
  aimFromKey,
  aimKey,
  aimText,
  battingFirstText,
  chaseQuestion,
  chasingText,
  defaultAim,
  fixtureContext,
  needQuestion,
  sideNeeds,
  type CalcFixture,
  type CalcTournament,
} from './calculator';

/** One-over matches keep the hand-worked numbers small. */
const oneOver = parsePlayingConditions({ ...getPreset('t5'), oversPerInnings: 1 });

function stateOf(inputs: MatchEventInput[], c: PlayingConditions = oneOver): MatchState {
  const r = replay(c, inputs.map(parseMatchEvent));
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const open = (side: 'home' | 'away'): MatchEventInput => {
  const [bat, bowl] = side === 'home' ? ['h', 'a'] : ['a', 'h'];
  return {
    type: 'inningsStart',
    battingSide: side,
    strikerId: `${bat}1`,
    nonStrikerId: `${bat}2`,
    bowlerId: `${bowl}1`,
  };
};
const balls = (sixes: number): MatchEventInput[] => [
  ...Array.from({ length: sixes }, (): MatchEventInput => ({
    type: 'ball',
    batRuns: 6,
    boundary: true,
  })),
  ...Array.from({ length: 6 - sixes }, (): MatchEventInput => ({ type: 'ball' })),
];
/** Home hits `home` sixes in its over, then away hits `away` sixes (stopping once it wins). */
function oneOverMatch(home: number, away: number): MatchState {
  const chase = balls(away);
  const winning = away > home ? home + 1 : 6;
  return stateOf([open('home'), ...balls(home), open('away'), ...chase.slice(0, winning)]);
}

const rules = parseTournamentRules({ schemaVersion: 1, name: 'Standard' });
const tournament = (over: Partial<CalcTournament['stages'][number]> = {}): CalcTournament => ({
  rules,
  draws: [],
  stages: [
    {
      id: 's1',
      name: 'League',
      kind: 'league',
      rounds: 1,
      ownConditions: null,
      conditions: oneOver,
      settings: { through: { perGroup: 0, bestNext: 0 }, carryOver: false },
      groups: [{ id: 'g1', name: 'League', teamIds: ['a', 'b', 'c', 'd'] }],
      ...over,
    } as CalcTournament['stages'][number],
  ],
});
const fixture = (
  id: string,
  home: string,
  away: string,
  state: MatchState | null = null,
): CalcFixture => ({
  id,
  home_team_id: home,
  away_team_id: away,
  group_id: 'g1',
  stage_id: 's1',
  state,
});

/*
 * a 36 beat d 18; b 30 beat c 24; c chased d's 12 in three balls (18).
 * After three matches a, b and c have 2 points each and d none. Left: a v b and c v d.
 */
const fixtures = [
  fixture('1', 'a', 'd', oneOverMatch(6, 3)),
  fixture('2', 'b', 'c', oneOverMatch(5, 4)),
  fixture('3', 'd', 'c', oneOverMatch(2, 5)),
  fixture('4', 'a', 'b'),
  fixture('5', 'c', 'd'),
];
const ctxOf = (f = fixtures[3]!, t = tournament()) => fixtureContext(t, fixtures, f)!;
const name = (id: string) => id.toUpperCase();

describe('fixtureContext', () => {
  it('collects the group’s results, the matches left and a typical score', () => {
    const ctx = ctxOf();
    expect(ctx.played.map((m) => m.id)).toEqual(['1', '2', '3']);
    expect(ctx.remaining.map((f) => f.id)).toEqual(['5']);
    expect(ctx.rows.map((r) => [r.teamId, r.points])).toEqual([
      ['a', 2],
      ['c', 2],
      ['b', 2],
      ['d', 0],
    ]);
    // First innings 36, 30 and 12.
    expect(ctx.score).toBe(26);
    expect(ctx.quotaBalls).toBe(6);
  });

  it('has nothing to say for a knockout, a decided match or a format with no overs limit', () => {
    const knockout = { ...tournament().stages[0]!, kind: 'knockout' } as never;
    expect(fixtureContext({ ...tournament(), stages: [knockout] }, fixtures, fixtures[3]!)).toBe(
      null,
    );
    expect(fixtureContext(tournament(), fixtures, fixtures[0]!)).toBe(null);
    const unlimited = { ...oneOver, oversPerInnings: null };
    expect(fixtureContext(tournament({ conditions: unlimited }), fixtures, fixtures[3]!)).toBe(
      null,
    );
  });
});

describe('aims', () => {
  it('aims for a place that goes through, else the place above, else staying top', () => {
    const through = ctxOf(
      fixtures[3],
      tournament({
        settings: { through: { perGroup: 2, bestNext: 0 }, carryOver: false },
      } as never),
    );
    expect(defaultAim(through, 'b')).toEqual({ place: 2 });
    expect(defaultAim(ctxOf(), 'b')).toEqual({ above: 'c' });
    expect(defaultAim(ctxOf(), 'a')).toEqual({ place: 1 });
  });

  it('offers every place but last and every other team', () => {
    expect(aimChoices(ctxOf(), 'a').map(aimKey)).toEqual([
      'place:1',
      'place:2',
      'place:3',
      'above:c',
      'above:b',
      'above:d',
    ]);
    expect(aimFromKey('above:c')).toEqual({ above: 'c' });
    expect(aimFromKey('place:3')).toEqual({ place: 3 });
    expect(aimText({ place: 1 }, name)).toBe('finish top');
    expect(aimText({ place: 2 }, name)).toBe('finish in the top 2');
    expect(aimText({ above: 'c' }, name)).toBe('finish above C');
  });
});

describe('what a side needs', () => {
  it('a win gives b 4 points to c’s 2: any win is enough', () => {
    const needs = sideNeeds(needQuestion(ctxOf(), 'away', { above: 'c' }, {}, 30), 30);
    expect(needs).toEqual({
      battingFirst: { kind: 'anyWin' },
      chasing: { kind: 'anyWin', target: 31 },
    });
    expect(chasingText(needs.chasing, 6)).toBe('Any win is enough (reach 31)');
  });

  it('assuming c also beats d (30 to 29), b needs to pass c on net run rate', () => {
    // c: 72 off 2.5 overs, 71 off 3: +5.133. b batting first: (60 − (54 − m)) / 2 > 5.133 → m ≥ 5.
    // b chasing 31: 61 / ((6 + k) / 6) − 27 > 5.133 → k ≤ 5 balls.
    const q = needQuestion(ctxOf(), 'away', { above: 'c' }, { '5': 'home' }, 30);
    const needs = sideNeeds(q, 30);
    expect(needs).toEqual({
      battingFirst: { kind: 'margin', runs: 5 },
      chasing: { kind: 'chaseWithin', target: 31, balls: 5 },
    });
    expect(battingFirstText(needs.battingFirst)).toBe('Win by at least 5 runs');
    expect(chasingText(needs.chasing, 6)).toBe('Reach 31 in 0.5 overs or fewer');
  });

  it('says when it can’t be done', () => {
    const t = { ...tournament(), rules: { ...rules, tieBreakers: ['wins', 'drawOfLots'] } };
    const ctx = ctxOf(fixtures[3], t as CalcTournament);
    const needs = sideNeeds(needQuestion(ctx, 'away', { above: 'c' }, { '5': 'home' }, 30), 30);
    expect(needs.battingFirst).toEqual({ kind: 'impossible' });
    expect(battingFirstText(needs.battingFirst)).toBe('Not possible, even with the biggest win');
    expect(chasingText(needs.chasing, 6)).toBe('Not possible, even with the fastest chase');
  });
});

describe('chaseQuestion', () => {
  const live = (events: MatchEventInput[]) => fixture('4', 'a', 'b', stateOf(events));

  it('uses the real first innings at the break', () => {
    const f = live([open('home'), ...balls(3)]);
    const chase = chaseQuestion(ctxOf(f), f.state!, { above: 'c' })!;
    expect(chase.question.side).toBe('away');
    expect(chase.first).toEqual({ runs: 18, legalBalls: 6, allOut: false, quotaBalls: 6 });
  });

  it('is quiet before the break, after the result and for a revised chase', () => {
    const during = live([open('home'), { type: 'ball', batRuns: 1 }]);
    expect(chaseQuestion(ctxOf(during), during.state!, { place: 1 })).toBe(null);
    const revised = live([
      open('home'),
      ...balls(3),
      { type: 'reviseInnings', overs: 1, target: 10 },
    ]);
    expect(chaseQuestion(ctxOf(revised), revised.state!, { place: 1 })).toBe(null);
  });
});
