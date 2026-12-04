import { describe, expect, it } from 'vitest';
import { parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import { effectiveEvents } from '../src/replay';
import {
  batterIn,
  bowled,
  bowler,
  conditions,
  dot,
  play,
  repeat,
  run,
  runs,
  start,
  wide,
} from './helpers';

/**
 * Correcting an earlier ball (issue #41). Balls record who faced and who bowled, so a correction
 * that changes what follows cannot silently move later balls to the wrong player: the scorer's
 * app sends the corrected ball with a repaired tail, and the engine accepts it only if every
 * recorded name still holds.
 */
const t5 = conditions('t5');

type BallInput = Extract<MatchEventInput, { type: 'ball' }>;

/** A ball as the app records it: with the striker, non-striker and bowler the scorer saw. */
const at =
  (strikerId: string, nonStrikerId: string | null, bowlerId: string) =>
  (e: MatchEventInput): MatchEventInput => ({
    ...(e as BallInput),
    strikerId,
    nonStrikerId,
    bowlerId,
  });

// Typed loosely so the schema tests below can also build invalid corrections.
const correction = (from: number, events: MatchEventInput[]): MatchEventInput =>
  ({ type: 'correction', from, events }) as unknown as MatchEventInput;

const errorCode = (events: MatchEventInput[]) => {
  const r = run(t5, events);
  return r.ok ? null : r.error.code;
};

describe('recorded names on a ball', () => {
  it('are accepted when they match the engine', () => {
    const s = play(t5, [start(), at('h1', 'h2', 'a1')(runs(1)), at('h2', 'h1', 'a1')(dot())]);
    expect(s.innings[0]!.batters.h2!.balls).toBe(1);
  });

  it('are optional: events without them replay as before', () => {
    expect(play(t5, [start(), runs(1), dot()]).innings[0]!.batters.h2!.balls).toBe(1);
  });

  it('reject a ball recorded for the wrong striker, non-striker or bowler', () => {
    expect(errorCode([start(), at('h2', 'h1', 'a1')(dot())])).toBe('strikerMismatch');
    expect(errorCode([start(), at('h1', 'h3', 'a1')(dot())])).toBe('nonStrikerMismatch');
    expect(errorCode([start(), at('h1', 'h2', 'a2')(dot())])).toBe('bowlerMismatch');
  });

  it('a bowler change records whether it starts an over or replaces a bowler mid-over', () => {
    const over = [start(), ...repeat(6, dot)];
    expect(
      play(t5, [...over, { type: 'bowlerChange', playerId: 'a2', overStart: true }]),
    ).toBeTruthy();
    expect(
      errorCode([start(), dot(), { type: 'bowlerChange', playerId: 'a2', overStart: true }]),
    ).toBe('overStartMismatch');
    expect(errorCode([...over, { type: 'bowlerChange', playerId: 'a2', overStart: false }])).toBe(
      'overStartMismatch',
    );
  });
});

describe('correction event', () => {
  it('safe case: a four that was a six, fixed in one event', () => {
    const s = play(t5, [
      start(),
      runs(4, true),
      dot(),
      dot(),
      correction(1, [runs(6, true), dot(), dot()]),
    ]);
    const inn = s.innings[0]!;
    expect(inn.runs).toBe(6);
    expect(inn.batters.h1).toMatchObject({ runs: 6, fours: 0, sixes: 1, balls: 3 });
  });

  it('safe case: runs off the bat that were leg byes', () => {
    const s = play(t5, [
      start(),
      runs(2),
      dot(),
      correction(1, [{ type: 'ball', extra: 'legBye', extraRuns: 2 }, dot()]),
    ]);
    const inn = s.innings[0]!;
    expect(inn.runs).toBe(2);
    expect(inn.extras.legByes).toBe(2);
    expect(inn.batters.h1!.runs).toBe(0);
  });

  it('keeps the original events in the log', () => {
    const log = [start(), runs(4, true), correction(1, [runs(6, true)])].map(parseMatchEvent);
    expect(log).toHaveLength(3);
    expect(effectiveEvents(log)).toEqual([log[0], parseMatchEvent(runs(6, true))]);
  });

  describe('case 2: the strike flips (2 runs were 1)', () => {
    const scored = [
      start(),
      at('h1', 'h2', 'a1')(runs(2)),
      at('h1', 'h2', 'a1')(dot()),
      at('h1', 'h2', 'a1')(runs(4, true)),
    ];

    it('the old tail is rejected at the first ball that now has the other striker', () => {
      const r = run(t5, [
        ...scored,
        correction(1, [at('h1', 'h2', 'a1')(runs(1)), ...scored.slice(2)]),
      ]);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe('strikerMismatch');
        expect(r.error.eventIndex).toBe(2);
      }
    });

    it('the repaired tail (the scorer confirms h2 faced them) is accepted', () => {
      const s = play(t5, [
        ...scored,
        correction(1, [
          at('h1', 'h2', 'a1')(runs(1)),
          at('h2', 'h1', 'a1')(dot()),
          at('h2', 'h1', 'a1')(runs(4, true)),
        ]),
      ]);
      const inn = s.innings[0]!;
      expect(inn.runs).toBe(5);
      expect(inn.batters.h1).toMatchObject({ runs: 1, balls: 1 });
      expect(inn.batters.h2).toMatchObject({ runs: 4, balls: 2, fours: 1 });
    });
  });

  describe('case 3a: a ball that was a wicket', () => {
    const scored = [start(), at('h1', 'h2', 'a1')(dot()), at('h1', 'h2', 'a1')(runs(4, true))];

    it('the old tail is rejected: the dismissed batter cannot face again', () => {
      const r = run(t5, [
        ...scored,
        correction(1, [at('h1', 'h2', 'a1')(bowled('h1')), scored[2]!]),
      ]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('strikerMismatch');
    });

    it('the repaired tail brings in the new batter and moves the balls to them', () => {
      const s = play(t5, [
        ...scored,
        correction(1, [
          at('h1', 'h2', 'a1')(bowled('h1')),
          batterIn('h3'),
          at('h3', 'h2', 'a1')(runs(4, true)),
        ]),
      ]);
      const inn = s.innings[0]!;
      expect(inn.wickets).toBe(1);
      expect(inn.bowlers.a1!.wickets).toBe(1);
      expect(inn.batters.h1).toMatchObject({ runs: 0, status: 'out' });
      expect(inn.batters.h3).toMatchObject({ runs: 4, balls: 1 });
    });
  });

  describe('case 3b: a wicket that was not out', () => {
    const scored = [
      start(),
      at('h1', 'h2', 'a1')(bowled('h1')),
      batterIn('h3'),
      at('h3', 'h2', 'a1')(runs(4, true)),
    ];

    it('the old tail is rejected: no vacancy for the new batter', () => {
      expect(
        errorCode([...scored, correction(1, [at('h1', 'h2', 'a1')(dot()), ...scored.slice(2)])]),
      ).toBe('noVacancy');
    });

    it('the repaired tail drops the new batter and gives the balls back', () => {
      const s = play(t5, [
        ...scored,
        correction(1, [at('h1', 'h2', 'a1')(dot()), at('h1', 'h2', 'a1')(runs(4, true))]),
      ]);
      const inn = s.innings[0]!;
      expect(inn.wickets).toBe(0);
      expect(inn.batters.h1).toMatchObject({ runs: 4, balls: 2, status: 'notOut' });
      expect(inn.batters.h3).toBeUndefined();
      expect(inn.battingOrder).toEqual(['h1', 'h2']);
    });
  });

  describe('case 4: a legal ball that was a wide (the over gets 7 deliveries)', () => {
    // a1's over, then a2 starts the next over. Ball 3 was really a wide.
    const firstOver = [start(), ...repeat(6, () => at('h1', 'h2', 'a1')(dot()))];
    const nextOver: MatchEventInput[] = [
      { type: 'bowlerChange', playerId: 'a2', overStart: true },
      at('h2', 'h1', 'a2')(dot()),
    ];
    const scored = [...firstOver, ...nextOver];
    const wideFix = at('h1', 'h2', 'a1')(wide());

    it('the old tail is rejected: the over has not ended when a2 comes on', () => {
      expect(errorCode([...scored, correction(3, [wideFix, ...scored.slice(4)])])).toBe(
        'overStartMismatch',
      );
    });

    it('the repaired tail gives the 7th delivery to a1 and starts a2’s over after it', () => {
      const s = play(t5, [
        ...scored,
        correction(3, [
          wideFix,
          ...repeat(4, () => at('h1', 'h2', 'a1')(dot())),
          { type: 'bowlerChange', playerId: 'a2', overStart: true },
        ]),
      ]);
      const inn = s.innings[0]!;
      expect(inn.legalBalls).toBe(6);
      expect(inn.extras.wides).toBe(1);
      expect(inn.bowlers.a1).toMatchObject({ legalBalls: 6, wides: 1, runs: 1 });
      expect(inn.bowlers.a2).toMatchObject({ legalBalls: 0 });
      expect(inn.bowlerId).toBe('a2');
    });

    it('the reverse (a wide that was legal) is rejected until the next over is moved up', () => {
      const withWide = [
        start(),
        at('h1', 'h2', 'a1')(wide()),
        ...repeat(6, () => at('h1', 'h2', 'a1')(dot())),
      ];
      // Six legal balls now end the over one delivery early; the last a1 ball has no over.
      expect(
        errorCode([
          ...withWide,
          correction(1, [at('h1', 'h2', 'a1')(dot()), ...withWide.slice(2)]),
        ]),
      ).toBe('bowlerMismatch');
    });
  });

  describe('undo and repeated corrections', () => {
    const scored = [start(), runs(4, true), dot()];

    it('undo straight after a correction restores the previous balls', () => {
      const s = play(t5, [...scored, correction(1, [runs(6, true), dot()]), { type: 'undo' }]);
      expect(s.innings[0]!.runs).toBe(4);
      expect(s.innings[0]!.legalBalls).toBe(2);
    });

    it('a later undo still removes one ball at a time', () => {
      const s = play(t5, [
        ...scored,
        correction(1, [runs(6, true), dot()]),
        runs(1),
        { type: 'undo' },
      ]);
      expect(s.innings[0]!.runs).toBe(6);
      expect(s.innings[0]!.legalBalls).toBe(2);
    });

    it('a corrected ball can be corrected again', () => {
      const s = play(t5, [
        ...scored,
        correction(1, [runs(6, true), dot()]),
        correction(1, [runs(3), dot()]),
      ]);
      expect(s.innings[0]!.runs).toBe(3);
    });

    it('can replace the innings start (wrong openers)', () => {
      const s = play(t5, [...scored, correction(0, [start('home', 'h3', 'h4'), runs(4, true)])]);
      expect(s.innings[0]!.batters.h3!.runs).toBe(4);
      expect(s.innings[0]!.batters.h1).toBeUndefined();
    });
  });

  describe('is rejected when', () => {
    it('`from` is past the end of the log', () => {
      expect(errorCode([start(), dot(), correction(2, [dot()])])).toBe('correctionOutOfRange');
    });

    it('it would leave the match unreplayable (a result that never happened)', () => {
      // A 1-over chase: correcting a dot into a six that wins, then the balls after it.
      const c = conditions('t5', { oversPerInnings: 1, maxOversPerBowler: 1 });
      const r = run(c, [
        start('home'),
        runs(4, true),
        ...repeat(5, dot),
        start('away'),
        dot(),
        dot(),
        correction(8, [runs(6, true), dot()]),
      ]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('matchComplete');
    });

    it('it contains an undo or another correction (schema)', () => {
      expect(() => parseMatchEvent(correction(0, [{ type: 'undo' }]))).toThrow();
      expect(() => parseMatchEvent(correction(0, [correction(0, [dot()])]))).toThrow();
    });
  });
});

describe('bowler change mid-over still works without the flag', () => {
  it('an injured bowler replaced mid-over (no overStart recorded)', () => {
    const s = play(t5, [start(), dot(), bowler('a2'), dot()]);
    expect(s.innings[0]!.bowlers.a2!.legalBalls).toBe(1);
  });
});
