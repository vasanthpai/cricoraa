import { describe, expect, it } from 'vitest';
import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type BallEvent,
  type DismissalKind,
  type MatchEvent,
  type MatchEventInput,
} from '@cricoraa/schema';
import {
  ballEvent,
  ballLog,
  batterChoices,
  bowlerChangeEvent,
  bowlerChoices,
  dismissalOptions,
  dismissalParts,
  dismissalText,
  extraBallEvent,
  extraFeedback,
  inningsAim,
  lastEventLabel,
  nextStep,
  openersProblem,
  penaltyEvent,
  resultText,
  retireEvent,
  scoreboard,
  swapStrikeEvent,
  thisOver,
  wicketEvent,
  extraOptions,
  wicketFeedback,
  type Roster,
} from './session';

// T5, 3 a side, no bowling limit except "not two overs in a row".
const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  playersPerSide: 3,
  maxOversPerBowler: 2,
});
const roster: Roster = {
  home: {
    name: 'Lions',
    players: [
      { id: 'h1', name: 'Lalit' },
      { id: 'h2', name: 'Lokesh' },
      { id: 'h3', name: 'Liyakat' },
    ],
  },
  away: {
    name: 'Tigers',
    players: [
      { id: 'a1', name: 'Tarun' },
      { id: 'a2', name: 'Tejas' },
      { id: 'a3', name: 'Tanmay' },
    ],
  },
};
const names = Object.fromEntries(
  [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
);

const events = (inputs: MatchEventInput[]): MatchEvent[] => inputs.map(parseMatchEvent);
function stateOf(inputs: MatchEventInput[]): MatchState {
  const r = replay(conditions, events(inputs));
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const open: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns = 0): MatchEventInput => ({ type: 'ball', batRuns });
const over = (bowler: string, runs = 0): MatchEventInput[] => [
  { type: 'bowlerChange', playerId: bowler },
  ...Array.from({ length: 6 }, () => ball(runs)),
];
const firstOver = [open, ...Array.from({ length: 6 }, () => ball())];

describe('nextStep', () => {
  it('starts with the openers of the side that bats first after the toss', () => {
    expect(nextStep(stateOf([]), 'away')).toEqual({ kind: 'openers', battingSide: 'away' });
  });

  it('asks for a ball once the openers and bowler are in', () => {
    expect(nextStep(stateOf([open]), 'home')).toEqual({ kind: 'ball' });
  });

  it('asks for the bowler at the end of an over', () => {
    expect(nextStep(stateOf(firstOver), 'home')).toEqual({ kind: 'bowler' });
  });

  it('asks for the chasing side’s openers after the first innings', () => {
    const inputs = [...firstOver, ...over('a2'), ...over('a3'), ...over('a2'), ...over('a3')];
    expect(nextStep(stateOf(inputs), 'home')).toEqual({ kind: 'openers', battingSide: 'away' });
  });

  it('reports the result when the match is over', () => {
    const chaseOpen: MatchEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    const inputs = [
      ...firstOver,
      ...over('a2'),
      ...over('a3'),
      ...over('a2'),
      ...over('a3'),
      chaseOpen,
      ball(1),
    ];
    const step = nextStep(stateOf(inputs), 'home');
    expect(step.kind).toBe('finished');
    if (step.kind === 'finished') {
      expect(resultText(step.result, roster)).toBe('Tigers won by 2 wickets with 29 balls left');
    }
  });
});

describe('inningsAim', () => {
  const quiet = (chase: boolean): MatchEventInput[] => {
    const [a, b] = chase ? ['h', 'a'] : ['a', 'h'];
    return [
      {
        type: 'inningsStart',
        battingSide: chase ? 'away' : 'home',
        strikerId: `${b}1`,
        nonStrikerId: `${b}2`,
        bowlerId: `${a}1`,
      },
      ...Array.from({ length: 6 }, () => ball()),
      ...['2', '3', '2', '3'].flatMap((n) => over(`${a}${n}`)),
    ];
  };
  const withSuperOver = (inputs: MatchEventInput[]): MatchState => {
    const r = replay({ ...conditions, superOverOnTie: true }, events(inputs));
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  };

  it('says nothing before the first innings, and the target before the chase', () => {
    expect(inningsAim(stateOf([]), 'home', roster)).toBeNull();
    expect(inningsAim(stateOf(quiet(false)), 'away', roster)).toBe('Tigers need 1 to win.');
  });

  it('a tied match goes to a super over, with no target until the second half of it', () => {
    const tied = [...quiet(false), ...quiet(true)];
    const state = withSuperOver(tied);
    expect(nextStep(state, 'home')).toEqual({ kind: 'openers', battingSide: 'away' });
    expect(inningsAim(state, 'away', roster)).toBe('Scores level: a super over. Tigers bat first.');
    const superOver: MatchEventInput[] = [
      {
        type: 'inningsStart',
        battingSide: 'away',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'h1',
      },
      ball(4),
      ...Array.from({ length: 5 }, () => ball()),
    ];
    expect(scoreboard(withSuperOver([...tied, ...superOver]))?.superOver).toBe(true);
    expect(inningsAim(withSuperOver([...tied, ...superOver]), 'home', roster)).toBe(
      'Lions need 5 to win.',
    );
  });
});

describe('openersProblem', () => {
  it('accepts two batters and a bowler', () => {
    expect(openersProblem(stateOf([]), 'home', 'h1', 'h2', 'a1')).toBeNull();
  });

  it('explains a missing or repeated choice', () => {
    expect(openersProblem(stateOf([]), 'home', 'h1', null, 'a1')).toBe('Choose the non-striker.');
    expect(openersProblem(stateOf([]), 'home', 'h1', 'h1', 'a1')).toBe(
      'Striker and non-striker must be different players.',
    );
  });
});

describe('bowlerChoices', () => {
  it('blocks the bowler of the last over, with the reason', () => {
    const choices = bowlerChoices(stateOf(firstOver), roster.away.players);
    expect(choices.map((c) => [c.player.name, c.reason])).toEqual([
      ['Tejas', null],
      ['Tanmay', null],
      ['Tarun', 'A bowler cannot bowl two overs in a row, or parts of them.'],
    ]);
    expect(choices.at(-1)!.figures).toBe('1 ov · 0 runs · 0 wkt');
  });

  it('blocks a bowler at their limit', () => {
    const inputs = [...firstOver, ...over('a2'), ...over('a1'), ...over('a3')];
    const tarun = bowlerChoices(stateOf(inputs), roster.away.players).find(
      (c) => c.player.id === 'a1',
    );
    expect(tarun?.reason).toBe('This bowler has bowled the maximum 2 overs.');
  });
});

describe('batterChoices', () => {
  it('leaves out the batters already in', () => {
    // Batters at the crease are left out; the rest show why they can't come in yet.
    const choices = batterChoices(stateOf([open]), roster.home.players);
    expect(choices.map((c) => [c.player.name, c.reason])).toEqual([
      ['Liyakat', 'Both batting positions are filled.'],
    ]);
  });
});

describe('recorded names on every event (ADR 0009)', () => {
  it('a ball scored on screen replays to the right total', () => {
    // Regression: the screen built balls without the schema defaults and the total became NaN.
    let state = stateOf([open]);
    const scored: MatchEvent[] = [parseMatchEvent(open)];
    for (const [runs, boundary] of [
      [1, false],
      [4, true],
    ] as const) {
      const event = ballEvent(state, runs, boundary);
      scored.push(event);
      const r = replay(conditions, scored);
      if (!r.ok) throw new Error(r.error.message);
      state = r.value;
    }
    expect(state.innings[0]).toMatchObject({ runs: 5, strikerId: 'h2' });
  });

  it('a ball records striker, non-striker and bowler', () => {
    expect(ballEvent(stateOf([open]), 4, true)).toMatchObject({
      type: 'ball',
      batRuns: 4,
      boundary: true,
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    });
  });

  it('a bowler change records whether it starts an over', () => {
    expect(bowlerChangeEvent(stateOf(firstOver), 'a2')).toEqual({
      type: 'bowlerChange',
      playerId: 'a2',
      overStart: true,
    });
  });
});

describe('scoreboard', () => {
  it('shows score, overs and run rate', () => {
    const s = stateOf([open, ball(4), ball(1), ball(0)]);
    expect(scoreboard(s)).toMatchObject({
      battingSide: 'home',
      runs: 5,
      wickets: 0,
      overs: '0.3',
      runRate: '10.00',
      chase: null,
    });
  });

  it('shows what the chase needs', () => {
    const chaseOpen: MatchEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    const inputs = [
      open,
      ball(6),
      ball(6),
      ...Array.from({ length: 4 }, () => ball()),
      ...over('a2'),
      ...over('a3'),
      ...over('a2'),
      ...over('a3'),
      chaseOpen,
      ball(2),
    ];
    expect(scoreboard(stateOf(inputs))?.chase).toEqual({
      target: 13,
      need: 11,
      ballsLeft: 29,
      requiredRate: '2.28',
    });
  });

  it('stops showing the chase once the innings is over', () => {
    const chaseOpen: MatchEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    const inputs = [
      open,
      ball(6),
      ball(6),
      ...Array.from({ length: 4 }, () => ball()),
      ...over('a2'),
      ...over('a3'),
      ...over('a2'),
      ...over('a3'),
      chaseOpen,
      ball(6),
      ball(6),
      ball(1),
    ];
    const state = stateOf(inputs);
    expect(state.result).not.toBeNull();
    expect(scoreboard(state)).toMatchObject({ runs: 13, chase: null, finished: true });
  });
});

describe('ballLog and thisOver', () => {
  it('labels the balls of the current over', () => {
    const inputs = [...firstOver, { type: 'bowlerChange', playerId: 'a2' } as const, ball(4)];
    const e = events(inputs);
    expect(thisOver(stateOf(inputs), ballLog(conditions, e)).map((b) => b.label)).toEqual(['4']);
  });

  it('keeps showing the finished over until the next bowler is chosen', () => {
    const inputs = [open, ball(1), ball(4), ...Array.from({ length: 4 }, () => ball())];
    const labels = thisOver(stateOf(inputs), ballLog(conditions, events(inputs))).map(
      (b) => b.label,
    );
    expect(labels).toEqual(['1', '4', '•', '•', '•', '•']);
  });

  it('ignores undone balls', () => {
    const inputs: MatchEventInput[] = [open, ball(6), { type: 'undo' }, ball(1)];
    const labels = thisOver(stateOf(inputs), ballLog(conditions, events(inputs))).map(
      (b) => b.label,
    );
    expect(labels).toEqual(['1']);
  });
});

describe('lastEventLabel', () => {
  it('says what Undo will remove', () => {
    const four: MatchEventInput = {
      type: 'ball',
      batRuns: 4,
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    };
    expect(lastEventLabel(events([open, four]), names)).toBe('4 by Lalit');
    expect(lastEventLabel(events([open, ball(0)]), names)).toBe('dot ball');
    // Moving a wrong name's balls isn't a step: Undo still means the ball, with the right name.
    const moved = { type: 'replacePlayer', playerId: open.strikerId, byId: 'h9' } as const;
    expect(lastEventLabel(events([open, four, moved]), { ...names, h9: 'Laxman' })).toBe(
      '4 by Laxman',
    );
    expect(lastEventLabel(events([...firstOver, ...over('a2').slice(0, 1)]), names)).toBe(
      'Tejas to bowl',
    );
    expect(lastEventLabel(events([open]), names)).toBe('start of innings');
    expect(lastEventLabel(events([]), names)).toBeNull();
  });
});

describe('extras', () => {
  // T5 defaults: wide and no-ball are worth 1, re-bowled, free hit after a no-ball.
  function score(events: MatchEvent[]) {
    const r = replay(conditions, events);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  }
  const opened = (): MatchEvent[] => [parseMatchEvent(open)];
  const after = (
    scored: MatchEvent[],
    build: (s: MatchState) => BallEvent,
  ): { events: MatchEvent[]; event: BallEvent } => {
    const event = build(score(scored));
    return { events: [...scored, event], event };
  };

  it('a wide with runs run: penalty plus the runs, not a legal ball', () => {
    const { events, event } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 2 }));
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 3, legalBalls: 0, strikerId: 'h1' });
    expect(extraFeedback(event, conditions, names)).toBe('Wide · 3 runs');
  });

  it('five leg byes, from an overthrow, are not a boundary', () => {
    // Found by a real match (Cricsheet 1335793).
    const { events, event } = after(opened(), (s) =>
      extraBallEvent(s, { kind: 'legBye', runs: 5 }),
    );
    expect(event).toMatchObject({ extraRuns: 5, boundary: false });
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 5, legalBalls: 1, strikerId: 'h2' });
    expect(inn.extras.legByes).toBe(5);
  });

  it('every extra can take runs plus four overthrows, up to 8', () => {
    const labels = (kind: 'wide' | 'noBall' | 'bye' | 'legBye', from?: 'bat' | 'bye') =>
      extraOptions(kind, from).map((o) => o.label);
    expect(labels('bye')).toEqual([
      '1',
      '2',
      '3',
      '4 (boundary)',
      '5 (overthrows)',
      '6 (overthrows)',
      '7 (overthrows)',
      '8 (overthrows)',
    ]);
    expect(labels('wide').slice(5)).toEqual([
      '+5 (overthrows)',
      '+6 (overthrows)',
      '+7 (overthrows)',
      '+8 (overthrows)',
    ]);
    expect(labels('noBall', 'bat')).toEqual([
      'No-ball only',
      '+1',
      '+2',
      '+3',
      '+4 (boundary)',
      '+6 (boundary)',
      '+5 (overthrows)',
      '+6 (overthrows)',
      '+7 (overthrows)',
      '+8 (overthrows)',
    ]);
    expect(labels('noBall', 'bye').at(-1)).toBe('+8 (overthrows)');
  });

  it('a wide, one run and four overthrows: six extras, no boundary', () => {
    const { events, event } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 5 }));
    expect(event).toMatchObject({ extraRuns: 5, boundary: false });
    expect(score(events).innings[0]).toMatchObject({ runs: 6, legalBalls: 0, strikerId: 'h2' });
  });

  it('a no-ball hit for two plus four overthrows is six runs to the batter, not a six', () => {
    const overthrows = extraOptions('noBall', 'bat').find((o) => o.label === '+6 (overthrows)')!;
    const { events, event } = after(opened(), (s) => extraBallEvent(s, overthrows.choice));
    expect(event).toMatchObject({ extra: 'noBall', batRuns: 6, boundary: false });
    const inn = score(events).innings[0]!;
    expect(inn.runs).toBe(7);
    expect(inn.batters.h1).toMatchObject({ runs: 6, sixes: 0 });
  });

  it('two runs plus four overthrows off the bat: 6 runs, not a six', () => {
    const event = ballEvent(stateOf([open]), 6, false);
    const inn = score([...opened(), event]).innings[0]!;
    expect(inn.batters.h1).toMatchObject({ runs: 6, sixes: 0 });
    expect(inn.strikerId).toBe('h1');
  });

  it('a wide that runs to the boundary counts four extras', () => {
    const { events } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 4 }));
    expect(score(events).innings[0]!.runs).toBe(5);
  });

  it('a no-ball hit for four: batter gets 4, free hit next', () => {
    const { events, event } = after(opened(), (s) =>
      extraBallEvent(s, { kind: 'noBall', runs: 4, from: 'bat' }),
    );
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 5, legalBalls: 0, freeHit: true });
    expect(inn.batters.h1!.runs).toBe(4);
    expect(extraFeedback(event, conditions, names)).toBe('No-ball · +4 to Lalit · Free hit next');
  });

  it('leg byes off a no-ball are recorded as leg byes', () => {
    const { events, event } = after(opened(), (s) =>
      extraBallEvent(s, { kind: 'noBall', runs: 1, from: 'legBye' }),
    );
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 2, strikerId: 'h2' });
    expect(inn.batters.h1!.runs).toBe(0);
    expect(extraFeedback(event, conditions, names)).toBe('No-ball · 1 leg bye · Free hit next');
  });

  it('byes and leg byes are legal balls and rotate the strike on odd runs', () => {
    const byes = after(opened(), (s) => extraBallEvent(s, { kind: 'bye', runs: 1 }));
    expect(score(byes.events).innings[0]).toMatchObject({
      runs: 1,
      legalBalls: 1,
      strikerId: 'h2',
    });
    expect(extraFeedback(byes.event, conditions, names)).toBe('1 bye');
    const legByes = after(opened(), (s) => extraBallEvent(s, { kind: 'legBye', runs: 4 }));
    expect(score(legByes.events).innings[0]).toMatchObject({ runs: 4, strikerId: 'h1' });
    expect(extraFeedback(legByes.event, conditions, names)).toBe('4 leg byes');
  });

  it('every extra records the striker, non-striker and bowler', () => {
    expect(extraBallEvent(stateOf([open]), { kind: 'bye', runs: 2 })).toMatchObject({
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    });
  });

  it('penalty runs go to the side chosen', () => {
    const events = [...opened(), penaltyEvent('home', 5)];
    expect(score(events).innings[0]!.runs).toBe(5);
    expect(lastEventLabel(events, names)).toBe('5 penalty runs');
  });

  it('labels extras for Undo without crediting the batter', () => {
    const { events } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 0 }));
    expect(lastEventLabel(events, names)).toBe('wd');
    const nb = after(opened(), (s) => extraBallEvent(s, { kind: 'noBall', runs: 2, from: 'bat' }));
    expect(lastEventLabel(nb.events, names)).toBe('nb2 by Lalit');
  });
});

describe('wickets', () => {
  const opened = (): MatchEvent[] => [parseMatchEvent(open)];
  function score(scored: MatchEvent[]) {
    const r = replay(conditions, scored);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  }
  const reasons = (s: MatchState, delivery: 'legal' | 'wide' | 'noBall') =>
    Object.fromEntries(dismissalOptions(s, delivery).map((o) => [o.kind, o.reason]));

  it('allows every way out off a legal ball (timed out comes later)', () => {
    const options = dismissalOptions(stateOf([open]), 'legal');
    expect(options.map((o) => o.label)).toEqual([
      'Bowled',
      'Caught',
      'LBW',
      'Run out',
      'Stumped',
      'Hit wicket',
      'Obstructing',
      'Hit twice',
    ]);
    expect(options.every((o) => o.reason === null)).toBe(true);
  });

  it('greys out what can’t happen off a wide', () => {
    expect(reasons(stateOf([open]), 'wide')).toMatchObject({
      bowled: 'Not out off a wide',
      caught: 'Not out off a wide',
      stumped: null,
      runOut: null,
    });
  });

  it('greys out bowled, caught and LBW on a free hit', () => {
    const afterNoBall = [
      ...opened(),
      extraBallEvent(stateOf([open]), { kind: 'noBall', runs: 0, from: 'bat' }),
    ];
    expect(reasons(score(afterNoBall), 'legal')).toMatchObject({
      bowled: 'Not out on a free hit',
      lbw: 'Not out on a free hit',
      runOut: null,
    });
    expect(reasons(stateOf([open]), 'noBall')).toMatchObject({ caught: 'Not out off a no-ball' });
  });

  it('a catch: batter out, bowler credited, a new batter is needed', () => {
    const event = wicketEvent(stateOf([open]), {
      kind: 'caught',
      delivery: 'legal',
      playerOutId: 'h1',
      fielderId: 'a2',
      runs: 0,
    });
    const s = score([...opened(), event]);
    const inn = s.innings[0]!;
    expect(inn).toMatchObject({ wickets: 1, strikerId: null, legalBalls: 1 });
    expect(inn.bowlers.a1!.wickets).toBe(1);
    expect(nextStep(s, 'home')).toEqual({ kind: 'batter' });
    expect(wicketFeedback(event, names)).toBe('OUT! Lalit c Tejas b Tarun');
    expect(lastEventLabel([...opened(), event], names)).toBe('W Lalit');
  });

  it('a run out of the non-striker after a completed run, batters crossed', () => {
    const event = wicketEvent(stateOf([open]), {
      kind: 'runOut',
      delivery: 'legal',
      playerOutId: 'h2',
      fielderId: 'a3',
      runs: 1,
      crossed: true,
    });
    const inn = score([...opened(), event]).innings[0]!;
    expect(inn).toMatchObject({ runs: 1, wickets: 1 });
    expect(inn.batters.h1!.runs).toBe(1);
    expect(inn.bowlers.a1!.wickets).toBe(0);
    expect(wicketFeedback(event, names)).toBe('OUT! Lokesh run out (Tanmay)');
  });

  it('a run out going for a leg bye: the runs are leg byes, not the batter’s', () => {
    // Found by a real match (Cricsheet 1380586).
    const event = wicketEvent(stateOf([open]), {
      kind: 'runOut',
      delivery: 'legal',
      playerOutId: 'h1',
      runs: 1,
      runsFrom: 'legBye',
      crossed: true,
    });
    expect(event).toMatchObject({ extra: 'legBye', extraRuns: 1, batRuns: 0 });
    const inn = score([...opened(), event]).innings[0]!;
    expect(inn).toMatchObject({ runs: 1, wickets: 1, legalBalls: 1 });
    expect(inn.extras.legByes).toBe(1);
    expect(inn.batters.h1!.runs).toBe(0);
  });

  it('a run out going for a bye off a no-ball', () => {
    const event = wicketEvent(stateOf([open]), {
      kind: 'runOut',
      delivery: 'noBall',
      playerOutId: 'h2',
      runs: 2,
      runsFrom: 'bye',
      crossed: false,
    });
    expect(event).toMatchObject({ extra: 'noBall', extraRuns: 2, noBallRunsKind: 'bye' });
    const inn = score([...opened(), event]).innings[0]!;
    expect(inn).toMatchObject({ runs: 3, wickets: 1, legalBalls: 0 });
    expect(inn.batters.h1!.runs).toBe(0);
  });

  it('a stumping off a wide', () => {
    const event = wicketEvent(stateOf([open]), {
      kind: 'stumped',
      delivery: 'wide',
      playerOutId: 'h1',
      fielderId: 'a3',
      runs: 0,
    });
    const inn = score([...opened(), event]).innings[0]!;
    expect(inn).toMatchObject({ runs: 1, wickets: 1, legalBalls: 0 });
    expect(wicketFeedback(event, names)).toBe('OUT! Lalit st †Tanmay b Tarun');
  });

  it('writes dismissals the way a scorecard does', () => {
    const text = (kind: DismissalKind, fielderId?: string) =>
      dismissalText({ kind, playerOutId: 'h1', fielderId }, 'a1', names);
    expect(text('bowled')).toBe('b Tarun');
    expect(text('caught', 'a1')).toBe('c & b Tarun');
    expect(text('caught')).toBe('caught b Tarun');
    expect(text('lbw')).toBe('lbw b Tarun');
    expect(text('runOut')).toBe('run out');
    expect(text('hitWicket')).toBe('hit wicket b Tarun');
    expect(text('obstructingTheField')).toBe('obstructing the field');
    expect(text('hitTheBallTwice')).toBe('hit the ball twice');
  });

  it('marks the fielder and the bowler in a dismissal, for colouring', () => {
    const parts = (kind: DismissalKind, fielderId?: string) =>
      dismissalParts({ kind, playerOutId: 'h1', fielderId }, 'a1', names);
    expect(parts('caught', 'a2')).toEqual([
      { text: 'c ', role: null },
      { text: 'Tejas', role: 'fielder' },
      { text: ' b ', role: null },
      { text: 'Tarun', role: 'bowler' },
    ]);
    expect(parts('caught', 'a1')).toEqual([
      { text: 'c & b ', role: null },
      { text: 'Tarun', role: 'bowler' },
    ]);
    expect(parts('stumped', 'a3')).toEqual([
      { text: 'st ', role: null },
      { text: '†Tanmay', role: 'fielder' },
      { text: ' b ', role: null },
      { text: 'Tarun', role: 'bowler' },
    ]);
    expect(parts('runOut', 'a2')).toEqual([
      { text: 'run out (', role: null },
      { text: 'Tejas', role: 'fielder' },
      { text: ')', role: null },
    ]);
    expect(parts('timedOut')).toEqual([{ text: 'timed out', role: null }]);
  });
});

describe('retire and swap strike', () => {
  it('retired hurt leaves a vacancy and can come back', () => {
    const events = [parseMatchEvent(open), retireEvent('h1', 'hurt')];
    const r = replay(conditions, events);
    expect(r.ok && r.value.innings[0]!.strikerId).toBeNull();
    expect(lastEventLabel(events, names)).toBe('Lalit retired hurt');
  });

  it('swap strike changes ends and labels the undo', () => {
    const events = [parseMatchEvent(open), swapStrikeEvent()];
    const r = replay(conditions, events);
    expect(r.ok && r.value.innings[0]!.strikerId).toBe('h2');
    expect(lastEventLabel(events, names)).toBe('strike swap');
  });
});
