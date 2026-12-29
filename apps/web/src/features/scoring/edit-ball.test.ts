import { describe, expect, it } from 'vitest';
import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type BallEvent,
  type DismissalKind,
  type MatchEvent,
  type PlayingConditions,
} from '@cricoraa/schema';
import { planEdit, stateBefore, type EditAnswers, type EditPlan } from './edit-ball';
import {
  ballEvent,
  bowlerChangeEvent,
  extraBallEvent,
  lastEventLabel,
  wicketEvent,
  type Roster,
} from './session';

// T5, 4 a side, up to 2 overs a bowler.
const t5 = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 4, maxOversPerBowler: 2 });
const roster: Roster = {
  home: {
    name: 'Lions',
    players: [
      { id: 'h1', name: 'Lalit' },
      { id: 'h2', name: 'Lokesh' },
      { id: 'h3', name: 'Liyakat' },
      { id: 'h4', name: 'Lucky' },
    ],
  },
  away: {
    name: 'Tigers',
    players: [
      { id: 'a1', name: 'Tarun' },
      { id: 'a2', name: 'Tejas' },
      { id: 'a3', name: 'Tanmay' },
      { id: 'a4', name: 'Tilak' },
    ],
  },
};
const names = Object.fromEntries(
  [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
);

/** What the scorer taps; turned into events the way the scoring screen builds them. */
type Tap =
  | number
  | 'wd'
  | { out: DismissalKind; who?: string; fielder?: string }
  | { bowl: string }
  | { in: string }
  | { open: 'home' | 'away' };

function stateOf(events: MatchEvent[], c: PlayingConditions = t5): MatchState {
  const r = replay(c, events);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}

function score(taps: Tap[], c: PlayingConditions = t5): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (const tap of taps) {
    const state = stateOf(events, c);
    const inn = state.innings.at(-1);
    let event: unknown;
    if (typeof tap === 'number') event = ballEvent(state, tap, tap === 4 || tap === 6);
    else if (tap === 'wd') event = extraBallEvent(state, { kind: 'wide', runs: 0 });
    else if ('out' in tap) {
      event = wicketEvent(state, {
        kind: tap.out,
        delivery: 'legal',
        playerOutId: tap.who ?? inn!.strikerId!,
        ...(tap.fielder ? { fielderId: tap.fielder } : {}),
        runs: 0,
      });
    } else if ('bowl' in tap) event = bowlerChangeEvent(state, tap.bowl);
    else if ('in' in tap) event = { type: 'batterIn', playerId: tap.in };
    else {
      const [bat, bowl] = tap.open === 'home' ? ['h', 'a'] : ['a', 'h'];
      event = {
        type: 'inningsStart',
        battingSide: tap.open,
        strikerId: `${bat}1`,
        nonStrikerId: `${bat}2`,
        bowlerId: `${bowl}1`,
      };
    }
    events.push(parseMatchEvent(event));
    stateOf(events, c);
  }
  return events;
}

/** The new version of the ball at `index`, built from the state before it like the edit pad. */
function edit(
  events: MatchEvent[],
  index: number,
  build: ((state: MatchState) => BallEvent) | null,
  answers: EditAnswers = {},
  c: PlayingConditions = t5,
): EditPlan {
  const before = stateBefore(c, events, index)!;
  return planEdit({
    conditions: c,
    events,
    roster,
    index,
    replacement: build ? build(before) : null,
    answers,
  });
}

function ready(plan: EditPlan) {
  if (plan.kind !== 'ready') throw new Error(`Expected ready, got ${JSON.stringify(plan)}`);
  return plan;
}

const innings = (events: MatchEvent[], c: PlayingConditions = t5) => stateOf(events, c).innings;

describe('editing an earlier ball', () => {
  // 0 open · 1: 1 · 2: 4 · 3: 0 · 4: 2 · 5: 1 · 6: 0 | 7 Tejas · 8: 1 · 9: 0
  const base = score([{ open: 'home' }, 1, 4, 0, 2, 1, 0, { bowl: 'a2' }, 1, 0]);

  it('changes a four to a six in one correction, with a preview of what changed', () => {
    const plan = ready(edit(base, 2, (s) => ballEvent(s, 6, true)));
    expect(plan.preview).toEqual([
      'Ball 0.2: 4 → 6',
      'Lions innings: 9/0 (1.2 ov) → 11/0 (1.2 ov)',
      'Lokesh 8* (5) → 10* (5)',
      'Tarun 1-0-8-0 → 1-0-10-0',
    ]);
    const after = innings([...base, plan.correction])[0]!;
    expect(after.runs).toBe(11);
    expect(after.batters.h2!.sixes).toBe(1);
  });

  it('turns runs into leg byes', () => {
    const plan = ready(edit(base, 4, (s) => extraBallEvent(s, { kind: 'legBye', runs: 2 })));
    const after = innings([...base, plan.correction])[0]!;
    expect(after.extras.legByes).toBe(2);
    expect(after.bowlers.a1!.runs).toBe(6);
  });

  it('asks who faced next when the strike changed, and follows the answer', () => {
    // Ball 0.4 was 2 runs, really 1: Lokesh, not Lalit, faced 0.5.
    const question = edit(base, 4, (s) => ballEvent(s, 1, false));
    expect(question).toEqual({
      kind: 'question',
      question: { kind: 'strike', ball: '0.5', followId: 'h1', asScoredId: 'h2' },
    });

    const follow = ready(edit(base, 4, (s) => ballEvent(s, 1, false), { strike: 'follow' }));
    const followed = innings([...base, follow.correction])[0]!;
    // The 1 at 0.5 and everything after moves to the other batter.
    expect([followed.batters.h1!.runs, followed.batters.h2!.runs]).toEqual([3, 5]);

    const asScored = ready(edit(base, 4, (s) => ballEvent(s, 1, false), { strike: 'asScored' }));
    expect(asScored.correction.type === 'correction' && asScored.correction.events[1]).toEqual({
      type: 'swapStrike',
    });
    const kept = innings([...base, asScored.correction])[0]!;
    expect([kept.batters.h1!.runs, kept.batters.h2!.runs]).toEqual([1, 7]);
    expect(kept.batters.h1!.balls).toBe(3);
  });

  it('asks who came in after a wicket the edit added; their later balls follow', () => {
    // Ball 0.3 was a dot, really Lokesh caught. The new batter faced his later balls.
    const caught = (s: MatchState) =>
      wicketEvent(s, {
        kind: 'caught',
        delivery: 'legal',
        playerOutId: 'h2',
        fielderId: 'a2',
        runs: 0,
      });
    const question = edit(base, 3, caught);
    expect(question.kind === 'question' && question.question.kind).toBe('newBatter');
    if (question.kind === 'question' && question.question.kind === 'newBatter') {
      expect(question.question.choices.filter((c) => !c.reason).map((c) => c.player.id)).toEqual([
        'h3',
        'h4',
      ]);
    }
    const plan = ready(edit(base, 3, caught, { newBatterId: 'h3' }));
    expect(plan.preview).toContain('Lokesh 8* (5) → 4 (2), c Tejas b Tarun');
    const after = innings([...base, plan.correction])[0]!;
    expect(after.wickets).toBe(1);
    expect(after.batters.h3!.runs).toBe(4);
    expect(after.battingOrder).toEqual(['h1', 'h2', 'h3']);
  });

  it('takes a wicket back: the new batter never came in', () => {
    const withWicket = score([{ open: 'home' }, 1, { out: 'bowled' }, { in: 'h3' }, 2, 1, 0, 0]);
    const plan = ready(edit(withWicket, 2, (s) => ballEvent(s, 0, false)));
    const after = innings([...withWicket, plan.correction])[0]!;
    expect(after.wickets).toBe(0);
    expect(after.battingOrder).toEqual(['h1', 'h2']);
    expect(after.batters.h2!.runs).toBe(3);
    expect(plan.preview).toContain('Liyakat 3* (2) → —');
  });

  it('moves the end of the over when a legal ball becomes a wide', () => {
    // The over goes on, so the next ball came from the same end: the scorer says who faced it.
    const plan = ready(
      edit(base, 3, (s) => extraBallEvent(s, { kind: 'wide', runs: 0 }), { strike: 'follow' }),
    );
    const after = innings([...base, plan.correction])[0]!;
    // Tarun's over now takes the first ball Tejas was scored with.
    expect(after.bowlers.a1!.legalBalls).toBe(6);
    expect(after.bowlers.a2!.legalBalls).toBe(1);
    expect(after.legalBalls).toBe(7);
  });

  it('moves the end of the over when a wide becomes a legal ball', () => {
    const events = score([{ open: 'home' }, 1, 'wd', 0, 0, 0, 0, 0, { bowl: 'a2' }, 1, 1]);
    const plan = ready(edit(events, 2, (s) => ballEvent(s, 0, false), { strike: 'follow' }));
    const after = innings([...events, plan.correction])[0]!;
    expect(after.bowlers.a1!.legalBalls).toBe(6);
    expect(after.bowlers.a2!.legalBalls).toBe(3);
  });

  it('asks who bowled an over the edit created', () => {
    const events = score([{ open: 'home' }, 0, 0, 0, 0, 0, 'wd', 1]);
    const question = edit(events, 6, (s) => ballEvent(s, 0, false));
    expect(question.kind === 'question' && question.question).toMatchObject({
      kind: 'bowler',
      key: '0:1',
      over: 2,
    });
    const plan = ready(
      edit(events, 6, (s) => ballEvent(s, 0, false), {
        bowlers: { '0:1': 'a2' },
        strike: 'follow',
      }),
    );
    expect(innings([...events, plan.correction])[0]!.bowlers.a2!.runs).toBe(1);
  });

  it('removes a ball tapped twice', () => {
    const plan = ready(edit(base, 1, null, { strike: 'follow' }));
    expect(plan.preview[0]).toBe('Ball 0.1: 1 → removed');
    expect(innings([...base, plan.correction])[0]!.legalBalls).toBe(7);
  });

  it('drops the balls after the match was won sooner', () => {
    const chase = score([
      ...([{ open: 'home' }, 1, 1, 1, 1, 1, 1] as Tap[]),
      ...[2, 3, 4, 5].flatMap((n): Tap[] => [{ bowl: n % 2 ? 'a3' : 'a2' }, 0, 0, 0, 0, 0, 0]),
      { open: 'away' },
      1,
      2,
      1,
      1,
    ]);
    // Target 7: the 2 was really a six, so the chase ended there.
    const index = chase.length - 3;
    const plan = ready(edit(chase, index, (s) => ballEvent(s, 6, true)));
    expect(plan.preview).toContain('2 later balls are no longer needed');
    expect(plan.preview.at(-1)).toBe(
      'Result: in progress → Tigers won by 3 wickets with 28 balls left',
    );
  });

  it('keeps the player of the match while the result stands, and drops it if the edit reopens', () => {
    const chase = score([
      ...([{ open: 'home' }, 1, 1, 1, 1, 1, 1] as Tap[]),
      ...[2, 3, 4, 5].flatMap((n): Tap[] => [{ bowl: n % 2 ? 'a3' : 'a2' }, 0, 0, 0, 0, 0, 0]),
      { open: 'away' },
      6,
      1,
    ]);
    const named = [...chase, parseMatchEvent({ type: 'playerOfMatch', playerId: 'a1' })];
    const after = (index: number, runs: number) => {
      const plan = ready(edit(named, index, (s) => ballEvent(s, runs, runs === 6)));
      return stateOf([...named, plan.correction]);
    };
    // Target 7. The 1 was a 2: Tigers still win on that ball, so the award stands.
    expect(after(chase.length - 1, 2).playerOfMatch).toBe('a1');
    // The 6 was a 4: Tigers end on 5/0 and still need two, so the match is open again.
    const reopened = after(chase.length - 2, 4);
    expect(reopened.result).toBeNull();
    expect(reopened.playerOfMatch).toBeUndefined();
  });

  it('refuses a change it cannot repair, and says what to do', () => {
    const allOut = score([
      { open: 'home' },
      { out: 'bowled' },
      { in: 'h3' },
      { out: 'bowled' },
      { in: 'h4' },
      { out: 'bowled' },
      { open: 'away' },
      1,
    ]);
    const plan = edit(allOut, 5, (s) => ballEvent(s, 0, false));
    expect(plan).toEqual({
      kind: 'blocked',
      reason: 'The innings no longer ends where it did. Undo back to that ball and score it again.',
    });
  });

  it('says when nothing changed', () => {
    expect(edit(base, 2, (s) => ballEvent(s, 4, true))).toEqual({
      kind: 'blocked',
      reason: 'That is the same as before.',
    });
  });

  it('can be undone, and the undo says what it removes', () => {
    const plan = ready(edit(base, 2, (s) => ballEvent(s, 6, true)));
    const corrected = [...base, plan.correction];
    expect(lastEventLabel(corrected, names)).toBe('edit');
    const undone = [...corrected, parseMatchEvent({ type: 'undo' })];
    expect(innings(undone)[0]!.runs).toBe(9);
  });

  it('every ball the scorer records names the batters and bowler (ADR 0009)', () => {
    const state = stateOf(score([{ open: 'home' }]));
    const balls = [
      ballEvent(state, 1, false),
      extraBallEvent(state, { kind: 'wide', runs: 0 }),
      wicketEvent(state, { kind: 'bowled', delivery: 'legal', playerOutId: 'h1', runs: 0 }),
    ];
    for (const ball of balls) {
      expect(ball).toMatchObject({ strikerId: 'h1', nonStrikerId: 'h2', bowlerId: 'a1' });
    }
  });
});
