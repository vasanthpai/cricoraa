import { describe, expect, it } from 'vitest';
import { getPreset, type PlayingConditions } from '@cricoraa/schema';
import {
  NO_XI,
  sameXi,
  selectAll,
  xiFromLast,
  battingFirst,
  bowlingPlan,
  conditionsFrom,
  describeConditions,
  rulesFormFor,
  rulesFormOf,
  togglePlayer,
  xiProblem,
  xisClash,
} from './setup';

describe('rulesFormFor', () => {
  it('shows the preset values as editable fields', () => {
    expect(rulesFormFor('t8TennisBall')).toEqual({
      oversPerInnings: '8',
      playersPerSide: '8',
      maxOversPerBowler: '2',
      wideRuns: '1',
      noBallRuns: '1',
      wideRebowled: true,
      noBallRebowled: true,
      freeHitOnNoBall: true,
      lastManStanding: false,
      retireAtRuns: '30',
      limitOvers: true,
      bowlersAllowedMore: [],
      partOverCountsAsOver: true,
      onTie: 'ask',
    });
  });

  it('leaves optional limits empty when the preset has none', () => {
    expect(rulesFormFor('t5').retireAtRuns).toBe('');
  });
});

describe('conditionsFrom', () => {
  it('returns the preset unchanged when nothing was edited', () => {
    const result = conditionsFrom('t20', { ...rulesFormFor('t20'), onTie: 'superOver' });
    expect(result).toEqual({ ok: true, value: getPreset('t20') });
  });

  it('asks the scorer on a tie by default, without making the format custom (ADR 0030)', () => {
    const result = conditionsFrom('t20', rulesFormFor('t20'));
    expect(result).toEqual({
      ok: true,
      value: { ...getPreset('t20'), superOverOnTie: false, tieDecidedBy: 'scorer' },
    });
    const tied = conditionsFrom('t5', { ...rulesFormFor('t5'), onTie: 'tie' });
    expect(tied.ok && [tied.value.superOverOnTie, tied.value.tieDecidedBy]).toEqual([
      false,
      'rules',
    ]);
    if (result.ok) expect(rulesFormOf(result.value).onTie).toBe('ask');
  });

  it('applies the edits and marks the format as custom', () => {
    const form = { ...rulesFormFor('t5'), playersPerSide: '7', wideRuns: '0', wideRebowled: false };
    const result = conditionsFrom('t5', form);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe('T5 (custom)');
    expect(result.value.playersPerSide).toBe(7);
    expect(result.value.extras).toMatchObject({ wideRuns: 0, wideRebowled: false });
    expect(result.value.oversPerInnings).toBe(5);
  });

  it('treats an empty retirement score as off', () => {
    const form = { ...rulesFormFor('t8TennisBall'), retireAtRuns: ' ' };
    const result = conditionsFrom('t8TennisBall', form);
    expect(result.ok && result.value.retirement.retireAtRuns).toBeNull();
  });

  it('the bowling limit tick box, not an empty number, turns the limit off', () => {
    const off = {
      ...rulesFormFor('t8TennisBall'),
      limitOvers: false,
      bowlersAllowedMore: [{ bowlers: '1', maxOvers: '3' }],
    };
    const result = conditionsFrom('t8TennisBall', off);
    expect(result.ok && result.value.maxOversPerBowler).toBeNull();
    expect(result.ok && result.value.bowlersAllowedMore).toEqual([]);

    // Ticked but cleared while typing a new number: ask for it, keep the limit on.
    const typing = { ...rulesFormFor('t8TennisBall'), maxOversPerBowler: '' };
    expect(conditionsFrom('t8TennisBall', typing)).toEqual({
      ok: false,
      errors: { maxOversPerBowler: 'Enter up to how many overs a bowler can bowl.' },
    });
  });

  it('starts with the limit off for formats without one', () => {
    const form = rulesFormFor('t20');
    expect(form.limitOvers).toBe(true);
    const unlimited = { ...form, limitOvers: false };
    expect(conditionsFrom('t20', unlimited).ok).toBe(true);
  });

  it('trims powerplays to the shorter innings', () => {
    const form = { ...rulesFormFor('odi50'), oversPerInnings: '20', maxOversPerBowler: '4' };
    const result = conditionsFrom('odi50', form);
    expect(result.ok && result.value.powerplays).toEqual([
      { fromOver: 1, toOver: 10 },
      { fromOver: 11, toOver: 20 },
    ]);
  });

  it('explains each invalid field in plain words', () => {
    const form = {
      ...rulesFormFor('t10'),
      oversPerInnings: '0',
      playersPerSide: '12',
      wideRuns: 'x',
      retireAtRuns: '-5',
    };
    expect(conditionsFrom('t10', form)).toEqual({
      ok: false,
      errors: {
        oversPerInnings: 'Overs: 1 to 50.',
        playersPerSide: 'Players per side: 2 to 11.',
        wideRuns: 'Runs for a wide: 0, 1 or 2.',
        retireAtRuns: 'Retire at: 1 run or more, or leave empty.',
      },
    });
  });

  it('keeps a bowler within the innings', () => {
    const form = { ...rulesFormFor('t10'), oversPerInnings: '3', maxOversPerBowler: '4' };
    expect(conditionsFrom('t10', form)).toEqual({
      ok: false,
      errors: { maxOversPerBowler: 'A bowler cannot be allowed more overs than the innings has.' },
    });
  });
});

describe('xiProblem', () => {
  const xi = (count: number, captainId: string | null = 'p1', keeperId: string | null = null) => ({
    playerIds: Array.from({ length: count }, (_, i) => `p${i + 1}`),
    captainId,
    keeperId,
  });

  it('accepts the right number of players with a captain', () => {
    expect(xiProblem(xi(6), 6)).toBeNull();
    expect(xiProblem(xi(6, 'p1', 'p2'), 6)).toBeNull();
  });

  it('needs exactly the players per side', () => {
    expect(xiProblem(xi(4), 6)).toBe('Pick 6 players (4 picked).');
    expect(xiProblem(xi(7), 6)).toBe('Pick 6 players (7 picked).');
  });

  it('needs a captain from the XI', () => {
    expect(xiProblem(xi(6, null), 6)).toBe('Choose a captain.');
    expect(xiProblem(xi(6, 'p9'), 6)).toBe('Choose a captain.');
  });

  it('allows no keeper, but a chosen keeper must be playing', () => {
    expect(xiProblem(xi(6, 'p1', 'p9'), 6)).toBe('Choose a keeper from the players picked.');
  });
});

describe('xisClash', () => {
  it('finds a player picked for both teams', () => {
    expect(xisClash(['a', 'b'], ['c', 'b'])).toBe('b');
    expect(xisClash(['a'], ['c'])).toBeNull();
  });
});

describe('battingFirst', () => {
  it('follows the toss winner’s choice', () => {
    expect(battingFirst({ winner: 'home', choice: 'bat' })).toBe('home');
    expect(battingFirst({ winner: 'home', choice: 'bowl' })).toBe('away');
    expect(battingFirst({ winner: 'away', choice: 'bat' })).toBe('away');
    expect(battingFirst({ winner: 'away', choice: 'bowl' })).toBe('home');
  });
});

describe('describeConditions', () => {
  it('sums up the format in one line', () => {
    expect(describeConditions(getPreset('t8TennisBall'))).toBe(
      '8 overs · 8 a side · up to 2 overs per bowler · retire at 30',
    );
    expect(describeConditions(getPreset('box6'))).toBe(
      '6 overs · 6 a side · up to 1 over per bowler · last man stands · retire at 25',
    );
  });
});

describe('part overs and the over limit', () => {
  it('counts a part over as a whole over unless the organizer turns it off', () => {
    const result = conditionsFrom('t5', { ...rulesFormFor('t5'), partOverCountsAsOver: false });
    expect(result.ok && result.value.partOverCountsAsOver).toBe(false);
    expect(result.ok && result.value.name).toBe('T5 (custom)');
    const same = conditionsFrom('t5', rulesFormFor('t5'));
    expect(same.ok && same.value.partOverCountsAsOver).toBe(true);
  });
});

describe('bowlers allowed more overs', () => {
  const twoOneOneOne = {
    ...rulesFormFor('t5'),
    bowlersAllowedMore: [{ bowlers: '1', maxOvers: '2' }],
  };

  it('adds the allowance (5 overs, 2+1+1+1)', () => {
    const result = conditionsFrom('t5', twoOneOneOne);
    expect(result.ok && result.value.bowlersAllowedMore).toEqual([{ bowlers: 1, maxOvers: 2 }]);
    expect(result.ok && result.value.name).toBe('T5 (custom)');
    expect(result.ok && describeConditions(result.value)).toBe(
      '5 overs · 11 a side · 1 bowler up to 2 overs, others 1',
    );
  });

  it('describes several allowances', () => {
    const form = {
      ...rulesFormFor('t10'),
      maxOversPerBowler: '1',
      bowlersAllowedMore: [
        { bowlers: '1', maxOvers: '3' },
        { bowlers: '2', maxOvers: '2' },
      ],
    };
    const result = conditionsFrom('t10', form);
    expect(result.ok && describeConditions(result.value)).toBe(
      '10 overs · 11 a side · 1 bowler up to 3 overs, 2 bowlers up to 2, others 1',
    );
  });

  it('explains an allowance that is not more than the normal limit', () => {
    const form = { ...twoOneOneOne, bowlersAllowedMore: [{ bowlers: '1', maxOvers: '1' }] };
    expect(conditionsFrom('t5', form)).toEqual({
      ok: false,
      errors: { bowlersAllowedMore: 'Must be more than the overs every bowler may bowl.' },
    });
  });

  it('explains blank or non-numeric rows', () => {
    const form = { ...twoOneOneOne, bowlersAllowedMore: [{ bowlers: '', maxOvers: '2' }] };
    expect(conditionsFrom('t5', form)).toEqual({
      ok: false,
      errors: { bowlersAllowedMore: 'Enter how many bowlers, and up to how many overs.' },
    });
  });
});

describe('bowlingPlan', () => {
  const plan = (overrides: Partial<PlayingConditions>) =>
    bowlingPlan({ ...getPreset('t8TennisBall'), ...overrides });

  it('splits 8 overs: 2 bowlers up to 2 each, the rest 1', () => {
    expect(
      plan({ maxOversPerBowler: 1, bowlersAllowedMore: [{ bowlers: 2, maxOvers: 2 }] }),
    ).toEqual({ text: '8 overs = 2 bowlers × 2 + 4 bowlers × 1.', bowlersNeeded: 6 });
  });

  it('works without exceptions', () => {
    expect(plan({ maxOversPerBowler: 2, bowlersAllowedMore: [] })).toEqual({
      text: '8 overs = 4 bowlers × 2.',
      bowlersNeeded: 4,
    });
  });

  it('uses only as many long spells as the overs need', () => {
    expect(
      plan({
        oversPerInnings: 5,
        maxOversPerBowler: 1,
        bowlersAllowedMore: [{ bowlers: 3, maxOvers: 3 }],
      }),
    ).toEqual({ text: '5 overs = 1 bowler × 3 + 1 bowler × 2.', bowlersNeeded: 2 });
  });

  it('shows a part spell for the last bowler', () => {
    expect(plan({ oversPerInnings: 5, maxOversPerBowler: 2, bowlersAllowedMore: [] })).toEqual({
      text: '5 overs = 2 bowlers × 2 + 1 bowler × 1.',
      bowlersNeeded: 3,
    });
  });

  it('has nothing to say without a limit', () => {
    expect(plan({ maxOversPerBowler: null, bowlersAllowedMore: [] })).toBeNull();
    expect(plan({ oversPerInnings: null })).toBeNull();
  });
});

describe('togglePlayer', () => {
  const none = { playerIds: [], captainId: null, keeperId: null };

  it('makes the usual captain the captain when they are picked', () => {
    const xi = togglePlayer(togglePlayer(none, 'p1', 'p2'), 'p2', 'p2');
    expect(xi).toEqual({ playerIds: ['p1', 'p2'], captainId: 'p2', keeperId: null });
  });

  it('keeps a captain chosen for this match', () => {
    const xi = { playerIds: ['p1'], captainId: 'p1', keeperId: null };
    expect(togglePlayer(xi, 'p2', 'p2').captainId).toBe('p1');
    // …or nobody, until the scorer chooses.
    expect(togglePlayer({ ...xi, playerIds: ['p2'], captainId: null }, 'p1', 'p2').captainId).toBe(
      null,
    );
  });

  it('clears the captain and keeper when they are taken out', () => {
    const xi = { playerIds: ['p1', 'p2'], captainId: 'p1', keeperId: 'p1' };
    expect(togglePlayer(xi, 'p1', 'p1')).toEqual({
      playerIds: ['p2'],
      captainId: null,
      keeperId: null,
    });
  });
});

describe('XI shortcuts', () => {
  const last = { playerIds: ['a', 'b', 'c'], captainId: 'a', keeperId: 'c' };

  it('takes the last XI from who can play now, dropping captaincy and keeping with them', () => {
    expect(xiFromLast(last, ['a', 'b', 'c', 'd'], 3)).toEqual(last);
    expect(xiFromLast(last, ['b', 'c', 'd'], 3)).toEqual({
      playerIds: ['b', 'c'],
      captainId: null,
      keeperId: 'c',
    });
    expect(xiFromLast(last, ['d'], 3)).toBeNull();
    // A bigger XI than this format takes is no shortcut.
    expect(xiFromLast(last, ['a', 'b', 'c'], 2)).toBeNull();
  });

  it('selects all only when the squad has exactly enough players', () => {
    expect(selectAll(NO_XI, ['a', 'b'], 3, null)).toBeNull();
    expect(selectAll(NO_XI, ['a', 'b', 'c', 'd'], 3, null)).toBeNull();
    expect(selectAll(NO_XI, ['a', 'b', 'c'], 3, 'b')).toEqual({
      playerIds: ['a', 'b', 'c'],
      captainId: 'b',
      keeperId: null,
    });
    // A captain and keeper already chosen stay.
    expect(
      selectAll({ playerIds: ['c'], captainId: 'c', keeperId: 'c' }, ['a', 'b', 'c'], 3, 'b'),
    ).toEqual({ playerIds: ['a', 'b', 'c'], captainId: 'c', keeperId: 'c' });
  });

  it('compares XIs in any order', () => {
    expect(sameXi(last, { ...last, playerIds: ['c', 'a', 'b'] })).toBe(true);
    expect(sameXi(last, { ...last, keeperId: null })).toBe(false);
  });
});
