import { nrrOf, replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import {
  canEndAllOut,
  canRevise,
  currentTarget,
  endings,
  reducedText,
  revision,
  revisionForm,
} from './interruptions';
import { inningsAim, type Roster } from './session';

// T5, 3 a side. Lions (home) bat first.
const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  playersPerSide: 3,
  maxOversPerBowler: null,
  bowlersAllowedMore: [],
  superOverOnTie: true,
});
const roster: Roster = {
  home: { name: 'Lions', players: [] },
  away: { name: 'Tigers', players: [] },
};
function stateOf(inputs: MatchEventInput[]): MatchState {
  const r = replay(conditions, inputs.map(parseMatchEvent));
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
const six = (n: number): MatchEventInput[] =>
  Array.from({ length: n }, () => ({ type: 'ball', batRuns: 6, boundary: true }));
const dots = (n: number): MatchEventInput[] => Array.from({ length: n }, () => ({ type: 'ball' }));
const declared: MatchEventInput = { type: 'inningsEnd', reason: 'declared' };
/** Lions 24, then the break. */
const atTheBreak = [open('home'), ...six(4), declared];

const revise = (state: MatchState, overs: string, target = revisionForm(state).target) =>
  revision(state, { overs, target }, roster);
const effect = (r: ReturnType<typeof revision>) => (r.ok ? r.effect : `refused: ${r.error}`);

describe('revision', () => {
  it('before the first ball: overs for both sides, no target', () => {
    const state = stateOf([]);
    expect(revisionForm(state)).toEqual({ overs: '5', target: '' });
    const r = revise(state, '3');
    expect(r).toEqual({
      ok: true,
      event: { type: 'reviseInnings', overs: 3 },
      effect: 'Each side bats 3 overs.',
    });
  });

  it('during the first innings: what is left, and that the chase is shorter too', () => {
    const state = stateOf([open('home'), ...dots(2)]);
    expect(effect(revise(state, '3'))).toBe(
      'Lions have 16 balls left. Tigers will also get 3 overs.',
    );
    expect(effect(revise(stateOf([open('home'), ...dots(6)]), '1'))).toBe(
      'This ends the Lions innings.',
    );
  });

  it('at the break: overs and target together', () => {
    const state = stateOf(atTheBreak);
    expect(revisionForm(state)).toEqual({ overs: '5', target: '25' });
    const r = revise(state, '3', '18');
    expect(r).toMatchObject({ ok: true, event: { overs: 3, target: 18 } });
    expect(effect(r)).toBe('Tigers need 18 in 3 overs.');
  });

  it('during the chase: what they need now, or that it is over', () => {
    const state = stateOf([...atTheBreak, open('away'), ...six(1), ...dots(1)]);
    expect(effect(revise(state, '2', '13'))).toBe('Tigers need 7 more runs from 10 balls.');
    expect(effect(revise(state, '2', '6'))).toBe(
      'This ends the match. Tigers won by 2 wickets with 10 balls left.',
    );
  });

  it('records the target even when the number stays the same, for net run rate', () => {
    const state = stateOf(atTheBreak);
    const r = revise(state, '2');
    if (!r.ok) throw new Error(r.error);
    expect(r.event).toEqual({ type: 'reviseInnings', overs: 2, target: 25 });
    const done = stateOf([
      ...atTheBreak,
      r.event,
      open('away'),
      ...six(2),
      ...dots(4),
      {
        type: 'bowlerChange',
        playerId: 'h2',
      },
      ...dots(6),
    ]);
    expect(nrrOf(done, 'home')?.batting).toMatchObject({ runs: 24, quotaBalls: 12 });
  });

  it('records a rain target that is the same as the plain one, once', () => {
    // A match cut before it started gets its rain (DLS) target at the break, and it can be the
    // first total plus one: the result is still decided by the rain rule (found by a real match,
    // Cricsheet 1308237).
    const state = stateOf(atTheBreak);
    const r = revise(state, '5', '25');
    expect(r).toMatchObject({ ok: true, event: { type: 'reviseInnings', overs: 5, target: 25 } });
    expect(effect(r)).toMatch(/as the rain target/);
    if (!r.ok) throw new Error(r.error);
    expect(effect(revise(stateOf([...atTheBreak, r.event]), '5', '25'))).toMatch(
      /Change the overs/,
    );
  });

  it('explains what can’t be saved', () => {
    const state = stateOf([open('home'), ...dots(6)]);
    expect(effect(revise(state, '5'))).toMatch(/Change the overs/);
    expect(effect(revise(state, ''))).toMatch(/Overs: a whole number/);
    expect(effect(revise(state, '2.3'))).toMatch(/Overs: a whole number/);
    expect(effect(revise(state, '6'))).toMatch(/at most 5 overs/);
    const later = stateOf([
      open('home'),
      ...dots(6),
      { type: 'bowlerChange', playerId: 'a2' },
      ...dots(1),
    ]);
    expect(effect(revise(later, '1'))).toMatch(/already been bowled/);
    expect(effect(revise(stateOf(atTheBreak), '3', '0'))).toMatch(/Target: a whole number/);
  });

  it('is not offered in or before a super over, or after the result', () => {
    const tied = [...atTheBreak, open('away'), ...six(4), declared];
    expect(canRevise(stateOf(atTheBreak))).toBe(true);
    expect(canRevise(stateOf(tied))).toBe(false);
    expect(canRevise(stateOf([...tied, open('away')]))).toBe(false);
    expect(currentTarget(stateOf([...tied, open('away')]))).toBeNull();
  });
});

it('a reduced match says so, until the overs are given back', () => {
  const reduced: MatchEventInput = { type: 'reviseInnings', overs: 3 };
  expect(reducedText(stateOf([]))).toBeNull();
  expect(reducedText(stateOf([reduced]))).toBe('Reduced to 3 overs');
  expect(reducedText(stateOf([reduced, { type: 'reviseInnings', overs: 5 }]))).toBeNull();
  const chase = stateOf([...atTheBreak, { type: 'reviseInnings', overs: 3, target: 18 }]);
  expect(inningsAim(chase, 'away', roster)).toBe('Tigers need 18 to win in 3 overs.');
});

describe('endings', () => {
  const effects = (state: MatchState) =>
    Object.fromEntries(endings(state, roster).map((e) => [e.key, e.effect]));

  it('before a ball: no result, or either side gives up', () => {
    expect(effects(stateOf([]))).toEqual({
      abandoned: 'The match ends: No result.',
      'gaveUp-home': 'The match ends: Tigers won: Lions forfeited.',
      'gaveUp-away': 'The match ends: Lions won: Tigers forfeited.',
      'awarded-home': 'The match ends: Lions were awarded the match.',
      'awarded-away': 'The match ends: Tigers were awarded the match.',
    });
  });

  it('in the first innings the batting side can also declare', () => {
    expect(effects(stateOf([open('home'), ...six(2)]))).toEqual({
      declared: 'The innings ends at 12/0. Tigers need 13.',
      abandoned: 'The match ends: No result.',
      'gaveUp-home': 'The match ends: Tigers won: Lions conceded.',
      'gaveUp-away': 'The match ends: Lions won: Tigers forfeited.',
      'awarded-home': 'The match ends: Lions were awarded the match.',
      'awarded-away': 'The match ends: Tigers were awarded the match.',
    });
  });

  it('nobody declares a chase, or at the break', () => {
    expect(effects(stateOf([...atTheBreak, open('away')]))).not.toHaveProperty('declared');
    expect(effects(stateOf(atTheBreak))).not.toHaveProperty('declared');
  });

  it('offers nothing after the result', () => {
    expect(endings(stateOf([{ type: 'inningsEnd', reason: 'abandoned' }]), roster)).toEqual([]);
  });
});

it('all out early only when just a retired-hurt batter is left', () => {
  const out: MatchEventInput = {
    type: 'ball',
    wicket: { kind: 'bowled', playerOutId: 'h1' },
  };
  const hurt: MatchEventInput = { type: 'retire', playerId: 'h2', kind: 'hurt' };
  expect(canEndAllOut(stateOf([open('home'), out]))).toBe(false);
  const left = [open('home'), hurt, { type: 'batterIn', playerId: 'h3' } as const, out];
  expect(canEndAllOut(stateOf(left))).toBe(true);
});
