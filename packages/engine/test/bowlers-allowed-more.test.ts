import { describe, expect, it } from 'vitest';
import { conditions, dotOver, play, repeat, dot, run, start } from './helpers';
import type { MatchEventInput } from '@cricoraa/schema';

/**
 * Local rule: everyone bowls up to `maxOversPerBowler`, but a few bowlers may bowl more,
 * first come first served. 5 overs "2+1+1+1": 1 over each, 1 bowler up to 2.
 */
const twoOneOneOne = conditions('t5', {
  maxOversPerBowler: 1,
  bowlersAllowedMore: [{ bowlers: 1, maxOvers: 2 }],
});

// Innings start puts a1 on for the first over.
const firstOver = (): MatchEventInput[] => [start(), ...repeat(6, dot)];

function rejection(c: Parameters<typeof run>[0], events: MatchEventInput[]) {
  const r = run(c, events);
  expect(r.ok).toBe(false);
  return r.ok ? null : r.error;
}

describe('bowlers allowed more overs', () => {
  it('lets one bowler bowl 2 overs and the rest 1 (2+1+1+1)', () => {
    const s = play(twoOneOneOne, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a3'),
      ...dotOver('a4'),
    ]);
    const inn = s.innings[0]!;
    expect(inn.bowlers.a1!.legalBalls).toBe(12);
    expect(inn.closed).not.toBeNull();
  });

  it('refuses a second bowler once the extra slot is taken', () => {
    const error = rejection(twoOneOneOne, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a3'),
      { type: 'bowlerChange', playerId: 'a2' },
    ]);
    expect(error?.code).toBe('bowlerOverLimit');
    expect(error?.message).toBe('Only 1 bowler may bowl more than 1 over.');
  });

  it('whoever bowls their extra over first takes the slot', () => {
    const s = play(twoOneOneOne, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a3'),
      ...dotOver('a2'),
    ]);
    expect(s.innings[0]!.bowlers.a2!.legalBalls).toBe(12);
    const error = rejection(twoOneOneOne, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a3'),
      ...dotOver('a2'),
      { type: 'bowlerChange', playerId: 'a1' },
    ]);
    expect(error?.code).toBe('bowlerOverLimit');
  });

  it('never lets anyone past the highest allowance', () => {
    const c = conditions('t10', {
      maxOversPerBowler: 1,
      bowlersAllowedMore: [{ bowlers: 1, maxOvers: 2 }],
    });
    const error = rejection(c, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a3'),
      { type: 'bowlerChange', playerId: 'a1' },
    ]);
    expect(error?.code).toBe('bowlerOverLimit');
    expect(error?.message).toBe('The most any bowler may bowl is 2 overs.');
  });

  it('handles several allowances (1 bowler up to 3, 2 bowlers up to 2)', () => {
    const c = conditions('t10', {
      maxOversPerBowler: 1,
      bowlersAllowedMore: [
        { bowlers: 1, maxOvers: 3 },
        { bowlers: 2, maxOvers: 2 },
      ],
    });
    const allowed = [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'), // a1: 2
      ...dotOver('a3'),
      ...dotOver('a2'), // a2: 2
      ...dotOver('a4'),
      ...dotOver('a1'), // a1: 3 — the 3-over slot
      ...dotOver('a3'), // a3: 2 — the last 2-over slot
    ];
    expect(play(c, allowed).innings[0]!.bowlers.a1!.legalBalls).toBe(18);

    const fourth = rejection(c, [...allowed, { type: 'bowlerChange', playerId: 'a4' }]);
    expect(fourth?.message).toBe('Only 3 bowlers may bowl more than 1 over.');
  });

  it('a second bowler cannot reach the 3-over slot already taken', () => {
    const c = conditions('t10', {
      maxOversPerBowler: 1,
      bowlersAllowedMore: [
        { bowlers: 1, maxOvers: 3 },
        { bowlers: 1, maxOvers: 2 },
      ],
    });
    const error = rejection(c, [
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'), // a1: 2
      ...dotOver('a2'), // a2: 2
      ...dotOver('a1'), // a1: 3
      ...dotOver('a3'),
      { type: 'bowlerChange', playerId: 'a2' }, // a2: 3 → only one bowler may bowl 3
    ]);
    expect(error?.code).toBe('bowlerOverLimit');
    expect(error?.message).toBe('Only 1 bowler may bowl 3 overs.');
  });

  it('scales the allowances when rain cuts the overs (10 → 5: 1 → 1, 3 → 2)', () => {
    const c = conditions('t10', {
      maxOversPerBowler: 1,
      bowlersAllowedMore: [{ bowlers: 1, maxOvers: 3 }],
    });
    const base: MatchEventInput[] = [
      { type: 'reviseInnings', overs: 5 },
      ...firstOver(),
      ...dotOver('a2'),
      ...dotOver('a1'),
      ...dotOver('a3'),
    ];
    expect(play(c, base).innings[0]!.bowlers.a1!.legalBalls).toBe(12);
    const error = rejection(c, [...base, { type: 'bowlerChange', playerId: 'a1' }]);
    expect(error?.message).toBe('The most any bowler may bowl is 2 overs.');
  });

  it('a part over uses an over: finishing someone else’s and bowling 1 more takes the slot', () => {
    const r = run(twoOneOneOne, [
      start(),
      ...repeat(3, dot),
      { type: 'bowlerChange', playerId: 'a2', overStart: false }, // a1 hurt mid-over
      ...repeat(3, dot),
      ...dotOver('a3'),
      ...dotOver('a2'), // a2 has bowled in 2 overs: the one 2-over slot
      ...dotOver('a4'),
      ...dotOver('a2'), // a third would make 2.3 overs
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('bowlerOverLimit');
  });

  it('undo frees the slot again', () => {
    const s = play(twoOneOneOne, [
      ...firstOver(),
      ...dotOver('a2'),
      { type: 'bowlerChange', playerId: 'a1' },
      { type: 'undo' },
      ...dotOver('a3'),
      ...dotOver('a2'), // a1 never bowled the extra over, so a2 can
    ]);
    expect(s.innings[0]!.bowlers.a2!.legalBalls).toBe(12);
  });

  it('a correction that changes who bowled the extra over moves the slot', () => {
    // 0 start, 1–6 a1, 7–13 a2's over, 14–20 a1's second over
    const events: MatchEventInput[] = [...firstOver(), ...dotOver('a2'), ...dotOver('a1')];
    expect(rejection(twoOneOneOne, [...events, ...dotOver('a3'), ...dotOver('a2')])?.code).toBe(
      'bowlerOverLimit',
    );
    const s = play(twoOneOneOne, [
      ...events,
      { type: 'correction', from: 14, events: dotOver('a3') } as unknown as MatchEventInput,
      ...dotOver('a2'),
    ]);
    expect(s.innings[0]!.bowlers.a1!.legalBalls).toBe(6);
    expect(s.innings[0]!.bowlers.a2!.legalBalls).toBe(12);
  });

  it('changes nothing when there are no allowances', () => {
    const error = rejection(conditions('t5'), [
      ...firstOver(),
      ...dotOver('a2'),
      { type: 'bowlerChange', playerId: 'a1' },
    ]);
    expect(error?.message).toBe('This bowler has bowled the maximum 1 overs.');
  });
});
